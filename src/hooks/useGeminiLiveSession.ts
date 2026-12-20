import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ActionExecutionRecord,
  AmbiguousContactAction,
  AssistantConnectionState,
  AssistantVoiceState,
  ContactEntry,
  PendingCallAction,
  ServerToClientMessage,
  ToolResultPayload,
  TranscriptEntry,
} from '../types/assistant.ts';
import {
  computeRmsAmplitude,
  downsampleBuffer,
  float32ToPcm16Base64,
  pcm16Base64ToFloat32,
} from '../lib/audio.ts';
import {
  detectBridgeEnvironment,
  executeOpenApp,
  executeOpenWhatsApp,
  executePhoneCall,
  lookupContactsAcrossSources,
} from '../lib/nativeBridge.ts';
import { sanitizePhoneNumber } from '../lib/contacts.ts';

interface UseGeminiLiveSessionOptions {
  confirmBeforeCall: boolean;
  voiceName: string;
}

function detectLanguageHint(text: string): string | undefined {
  if (/[\u0900-\u097F]/.test(text)) return 'Devanagari';
  if (/[\u0980-\u09FF]/.test(text)) return 'Bengali';
  if (/[\u0A00-\u0A7F]/.test(text)) return 'Punjabi';
  if (/[\u0A80-\u0AFF]/.test(text)) return 'Gujarati';
  if (/[\u0B80-\u0BFF]/.test(text)) return 'Tamil';
  if (/[\u0C00-\u0C7F]/.test(text)) return 'Telugu';
  if (/[\u0C80-\u0CFF]/.test(text)) return 'Kannada';
  if (/[\u0D00-\u0D7F]/.test(text)) return 'Malayalam';
  if (/[\u0600-\u06FF]/.test(text)) return 'Urdu';
  if (/\b(kya|hai|hoon|karo|kholo|chalao|mein|baat|nahi|haan|mummy|papa|bhai|ko|se|ka|ki|ke|theek|acha|achha)\b/i.test(text)) {
    return 'Hinglish';
  }
  if (/[a-zA-Z]{3,}/.test(text)) return 'English';
  return undefined;
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function useGeminiLiveSession({
  confirmBeforeCall,
  voiceName,
}: UseGeminiLiveSessionOptions) {
  const [connectionState, setConnectionState] =
    useState<AssistantConnectionState>('disconnected');
  const [voiceState, setVoiceState] = useState<AssistantVoiceState>('idle');
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [micAvailable, setMicAvailable] = useState<boolean | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [detectedLanguage, setDetectedLanguage] = useState<string>('Auto');
  const [audioLevel, setAudioLevel] = useState(0);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [actionHistory, setActionHistory] = useState<ActionExecutionRecord[]>([]);
  const [pendingCall, setPendingCall] = useState<PendingCallAction | null>(null);
  const [ambiguousContact, setAmbiguousContact] =
    useState<AmbiguousContactAction | null>(null);

  // Refs to avoid stale closures inside audio/WebSocket callbacks
  const wsRef = useRef<WebSocket | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const activeOutputSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef<number>(0);
  const isMicMutedRef = useRef(false);
  const confirmBeforeCallRef = useRef(confirmBeforeCall);
  const voiceNameRef = useRef(voiceName);
  const pendingCallRef = useRef<PendingCallAction | null>(null);
  const activeUserEntryIdRef = useRef<string | null>(null);
  const activeAssistantEntryIdRef = useRef<string | null>(null);
  const levelDecayTimerRef = useRef<number | null>(null);

  useEffect(() => {
    isMicMutedRef.current = isMicMuted;
  }, [isMicMuted]);

  useEffect(() => {
    confirmBeforeCallRef.current = confirmBeforeCall;
  }, [confirmBeforeCall]);

  useEffect(() => {
    voiceNameRef.current = voiceName;
  }, [voiceName]);

  useEffect(() => {
    pendingCallRef.current = pendingCall;
  }, [pendingCall]);

  const stopOutputPlayback = useCallback(() => {
    for (const source of activeOutputSourcesRef.current) {
      try {
        source.stop();
        source.disconnect();
      } catch {
        // Already stopped
      }
    }
    activeOutputSourcesRef.current.clear();
    if (outputAudioCtxRef.current) {
      nextStartTimeRef.current = outputAudioCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
    setAudioLevel(0);
  }, []);

  const appendActionRecord = useCallback((record: ActionExecutionRecord) => {
    setActionHistory((prev) => [record, ...prev].slice(0, 50));
    setTranscript((prev) => [
      ...prev,
      {
        id: makeId('tr-act'),
        role: 'action',
        text: record.summary,
        timestamp: record.timestamp,
        actionRecord: record,
      },
    ]);
  }, []);

  const sendToolResponse = useCallback(
    (callId: string, name: string, response: ToolResultPayload) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'tool_response',
            callId,
            name,
            response,
          })
        );
      }
    },
    []
  );

  const finalizeTranscriptStream = useCallback((role: 'user' | 'assistant') => {
    const idRef = role === 'user' ? activeUserEntryIdRef : activeAssistantEntryIdRef;
    const targetId = idRef.current;
    if (!targetId) return;
    idRef.current = null;
    setTranscript((prev) =>
      prev.map((entry) =>
        entry.id === targetId ? { ...entry, isStreaming: false } : entry
      )
    );
  }, []);

  const upsertStreamingTranscript = useCallback(
    (role: 'user' | 'assistant', chunk: string) => {
      if (!chunk) return;
      const idRef = role === 'user' ? activeUserEntryIdRef : activeAssistantEntryIdRef;
      const hint = detectLanguageHint(chunk);
      if (hint && role === 'user') {
        setDetectedLanguage(hint);
      }

      if (!idRef.current) {
        const newId = makeId(role === 'user' ? 'tr-u' : 'tr-a');
        idRef.current = newId;
        setTranscript((prev) => [
          ...prev,
          {
            id: newId,
            role,
            text: chunk,
            timestamp: Date.now(),
            languageHint: hint,
            isStreaming: true,
          },
        ]);
      } else {
        const existingId = idRef.current;
        setTranscript((prev) =>
          prev.map((entry) => {
            if (entry.id !== existingId) return entry;
            const combined = entry.text + chunk;
            const combinedHint = detectLanguageHint(combined) || entry.languageHint;
            if (combinedHint && role === 'user') {
              setDetectedLanguage(combinedHint);
            }
            return {
              ...entry,
              text: combined,
              languageHint: combinedHint,
              isStreaming: true,
            };
          })
        );
      }
    },
    []
  );

  const handleToolCall = useCallback(
    async (callId: string, name: string, args: Record<string, unknown>) => {
      const platform = detectBridgeEnvironment();
      setVoiceState('thinking');

      const recordAndReply = (
        result: ToolResultPayload,
        extra?: Partial<ActionExecutionRecord>
      ) => {
        const record: ActionExecutionRecord = {
          id: makeId('act'),
          toolName: name,
          args,
          status: result.status,
          executed: result.executed,
          platform: result.platform,
          summary: result.message,
          targetUrl: result.target,
          contact: result.contact,
          matches: result.matches,
          timestamp: Date.now(),
          ...extra,
        };
        appendActionRecord(record);
        sendToolResponse(callId, name, result);
      };

      if (name === 'openApp') {
        const appName = typeof args.appName === 'string' ? args.appName : '';
        const res = await executeOpenApp(appName);
        recordAndReply(res);
        return;
      }

      if (name === 'openWhatsApp') {
        const phoneNumber = typeof args.phoneNumber === 'string' ? args.phoneNumber : undefined;
        const message = typeof args.message === 'string' ? args.message : undefined;
        const res = await executeOpenWhatsApp(phoneNumber, message);
        recordAndReply(res);
        return;
      }

      if (name === 'searchContacts') {
        const query = typeof args.query === 'string' ? args.query : '';
        const lookup = lookupContactsAcrossSources(query);
        if (lookup.matchType === 'none') {
          recordAndReply({
            executed: false,
            status: 'not_found',
            platform: lookup.platform,
            message:
              lookup.source === 'native'
                ? `No contact matching "${query}" was found on this device.`
                : `No contact matching "${query}" was found in your local saved contacts. You can add it in the Contacts tab.`,
          });
          return;
        }
        recordAndReply({
          executed: true,
          status: lookup.matchType === 'ambiguous' ? 'ambiguous' : 'executed',
          platform: lookup.platform,
          matches: lookup.matches,
          contact: lookup.matches.length === 1 ? lookup.matches[0] : undefined,
          message:
            lookup.matches.length === 1
              ? `Found ${lookup.matches[0].name} (${lookup.matches[0].phoneNumber}) in ${lookup.source} contacts.`
              : `Found ${lookup.matches.length} contacts matching "${query}": ${lookup.matches.map((m) => `${m.name} (${m.phoneNumber})`).join(', ')}.`,
        });
        return;
      }

      if (name === 'callContact') {
        const query = typeof args.query === 'string' ? args.query : '';
        const lookup = lookupContactsAcrossSources(query);

        if (lookup.matchType === 'none') {
          recordAndReply({
            executed: false,
            status: 'not_found',
            platform: lookup.platform,
            message:
              lookup.source === 'native'
                ? `I couldn't find a contact matching "${query}" on this device. I will not guess a phone number.`
                : `I couldn't find "${query}" in your saved local contacts. Add the contact in the Contacts tab or say the phone number directly.`,
          });
          return;
        }

        if (lookup.matchType === 'ambiguous') {
          setAmbiguousContact({
            id: makeId('ambig'),
            type: 'ambiguous_contact',
            query,
            matches: lookup.matches,
            toolCallId: callId,
            createdAt: Date.now(),
          });
          recordAndReply({
            executed: false,
            status: 'ambiguous',
            platform: lookup.platform,
            matches: lookup.matches,
            message: `Multiple contacts match "${query}": ${lookup.matches
              .map((m) => `${m.name} (${m.phoneNumber})`)
              .join(', ')}. Please ask the user which one they want to call.`,
          });
          return;
        }

        const matched = lookup.matches[0];
        setAmbiguousContact(null);

        if (confirmBeforeCallRef.current) {
          const pending: PendingCallAction = {
            id: makeId('pending'),
            type: 'call',
            displayName: matched.name,
            phoneNumber: matched.phoneNumber,
            relation: matched.relation,
            source: matched.source,
            reason: 'Safe call confirmation is enabled.',
            toolCallId: callId,
            createdAt: Date.now(),
          };
          setPendingCall(pending);
          recordAndReply({
            executed: false,
            status: 'awaiting_confirmation',
            platform: lookup.platform,
            contact: matched,
            requiresConfirmation: true,
            confirmationPrompt: `Confirm calling ${matched.name} (${matched.phoneNumber})?`,
            message: `Matched ${matched.name} (${matched.phoneNumber}). Waiting for user confirmation before dialing. Ask the user to confirm yes or no.`,
          });
          return;
        }

        const callRes = executePhoneCall(matched.phoneNumber, matched.name);
        recordAndReply({
          ...callRes,
          contact: matched,
        });
        return;
      }

      if (name === 'callNumber') {
        const rawNumber = typeof args.phoneNumber === 'string' ? args.phoneNumber : '';
        const clean = sanitizePhoneNumber(rawNumber);
        if (!clean) {
          recordAndReply({
            executed: false,
            status: 'invalid',
            platform,
            message: `"${rawNumber}" is not a valid phone number, so no call was started.`,
          });
          return;
        }

        if (confirmBeforeCallRef.current) {
          const pending: PendingCallAction = {
            id: makeId('pending'),
            type: 'call',
            displayName: clean,
            phoneNumber: clean,
            source: 'direct_number',
            reason: 'Safe call confirmation is enabled.',
            toolCallId: callId,
            createdAt: Date.now(),
          };
          setPendingCall(pending);
          recordAndReply({
            executed: false,
            status: 'awaiting_confirmation',
            platform,
            requiresConfirmation: true,
            confirmationPrompt: `Confirm calling ${clean}?`,
            message: `Ready to call ${clean}. Waiting for confirmation before dialing. Ask the user to confirm yes or no.`,
          });
          return;
        }

        const callRes = executePhoneCall(clean);
        recordAndReply(callRes);
        return;
      }

      if (name === 'confirmPendingAction') {
        const shouldConfirm = Boolean(args.confirm);
        const pending = pendingCallRef.current;
        if (!pending) {
          recordAndReply({
            executed: false,
            status: 'invalid',
            platform,
            message: 'There is no pending call waiting for confirmation.',
          });
          return;
        }

        setPendingCall(null);
        if (!shouldConfirm) {
          recordAndReply({
            executed: false,
            status: 'cancelled',
            platform,
            message: `Cancelled the call to ${pending.displayName}.`,
          });
          return;
        }

        const callRes = executePhoneCall(pending.phoneNumber, pending.displayName);
        recordAndReply(callRes);
        return;
      }

      recordAndReply({
        executed: false,
        status: 'unsupported',
        platform,
        message: `Tool "${name}" is not allowed.`,
      });
    },
    [appendActionRecord, sendToolResponse]
  );

  const playPcm24kChunk = useCallback((base64Data: string) => {
    const ctx = outputAudioCtxRef.current;
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const float32 = pcm16Base64ToFloat32(base64Data);
    if (float32.length === 0) return;

    const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
    audioBuffer.copyToChannel(float32 as Float32Array<ArrayBuffer>, 0);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startTime = Math.max(now + 0.02, nextStartTimeRef.current);
    source.start(startTime);
    nextStartTimeRef.current = startTime + audioBuffer.duration;

    activeOutputSourcesRef.current.add(source);
    setVoiceState('speaking');
    setAudioLevel(Math.max(0.2, computeRmsAmplitude(float32)));

    source.onended = () => {
      activeOutputSourcesRef.current.delete(source);
      if (activeOutputSourcesRef.current.size === 0) {
        setVoiceState((current) => (current === 'speaking' ? 'listening' : current));
        setAudioLevel(0);
      }
    };
  }, []);

  const cleanupResources = useCallback(() => {
    stopOutputPlayback();

    if (levelDecayTimerRef.current) {
      window.clearTimeout(levelDecayTimerRef.current);
      levelDecayTimerRef.current = null;
    }

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
        processorRef.current.onaudioprocess = null;
      } catch {
        // Ignore
      }
      processorRef.current = null;
    }

    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.disconnect();
      } catch {
        // Ignore
      }
      sourceNodeRef.current = null;
    }

    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) {
        track.stop();
      }
      micStreamRef.current = null;
    }

    if (inputAudioCtxRef.current) {
      void inputAudioCtxRef.current.close().catch(() => {});
      inputAudioCtxRef.current = null;
    }

    if (outputAudioCtxRef.current) {
      void outputAudioCtxRef.current.close().catch(() => {});
      outputAudioCtxRef.current = null;
    }

    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'close' }));
        }
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }

    activeUserEntryIdRef.current = null;
    activeAssistantEntryIdRef.current = null;
    setAudioLevel(0);
  }, [stopOutputPlayback]);

  const startSession = useCallback(async () => {
    if (connectionState === 'connected' || connectionState === 'connecting') {
      return;
    }

    cleanupResources();
    setErrorMessage(null);
    setConnectionState('connecting');
    setVoiceState('idle');

    // Create output audio context inside user gesture (24kHz for Gemini Live playback)
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;

    const outputCtx = new AudioCtx({ sampleRate: 24000 });
    outputAudioCtxRef.current = outputCtx;
    nextStartTimeRef.current = outputCtx.currentTime;
    if (outputCtx.state === 'suspended') {
      await outputCtx.resume().catch(() => {});
    }

    // Open WebSocket to server proxy
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/live?voice=${encodeURIComponent(
      voiceNameRef.current
    )}`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as ServerToClientMessage;

        switch (msg.type) {
          case 'ready':
            setConnectionState('connected');
            setVoiceState('listening');
            break;

          case 'audio':
            if (msg.data) {
              finalizeTranscriptStream('user');
              playPcm24kChunk(msg.data);
            }
            break;

          case 'input_transcript':
            if (msg.text) {
              upsertStreamingTranscript('user', msg.text);
            }
            break;

          case 'output_transcript':
            if (msg.text) {
              finalizeTranscriptStream('user');
              upsertStreamingTranscript('assistant', msg.text);
            }
            break;

          case 'interrupted':
            stopOutputPlayback();
            finalizeTranscriptStream('assistant');
            setVoiceState('interrupted');
            window.setTimeout(() => {
              setVoiceState((curr) => (curr === 'interrupted' ? 'listening' : curr));
            }, 350);
            break;

          case 'turn_complete':
            finalizeTranscriptStream('user');
            finalizeTranscriptStream('assistant');
            if (activeOutputSourcesRef.current.size === 0) {
              setVoiceState('listening');
            }
            break;

          case 'tool_call':
            if (msg.callId && msg.name) {
              void handleToolCall(msg.callId, msg.name, msg.args || {});
            }
            break;

          case 'error':
            setErrorMessage(msg.message || 'Voice session error.');
            setConnectionState('error');
            break;

          case 'closed':
            setConnectionState((prev) => (prev === 'error' ? 'error' : 'disconnected'));
            setVoiceState('idle');
            break;
        }
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onerror = () => {
      setErrorMessage('Could not connect to the live voice server. Please retry.');
      setConnectionState('error');
    };

    ws.onclose = () => {
      setConnectionState((prev) =>
        prev === 'error' ? 'error' : 'disconnected'
      );
      setVoiceState('idle');
    };

    // Request microphone access (gracefully allow text-only if unavailable/denied)
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMicAvailable(false);
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      micStreamRef.current = stream;
      setMicAvailable(true);

      const inputCtx = new AudioCtx({ sampleRate: 16000 });
      inputAudioCtxRef.current = inputCtx;
      if (inputCtx.state === 'suspended') {
        await inputCtx.resume().catch(() => {});
      }

      const source = inputCtx.createMediaStreamSource(stream);
      sourceNodeRef.current = source;

      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      processor.onaudioprocess = (e) => {
        if (isMicMutedRef.current) return;
        const activeWs = wsRef.current;
        if (!activeWs || activeWs.readyState !== WebSocket.OPEN) return;

        const rawSamples = e.inputBuffer.getChannelData(0);
        const resampled = downsampleBuffer(rawSamples, inputCtx.sampleRate, 16000);
        const amp = computeRmsAmplitude(resampled);

        if (activeOutputSourcesRef.current.size === 0 && amp > 0.04) {
          setAudioLevel(amp);
        }

        const base64 = float32ToPcm16Base64(resampled);
        activeWs.send(JSON.stringify({ type: 'audio', data: base64 }));
      };

      source.connect(processor);
      processor.connect(inputCtx.destination);
    } catch {
      // Allow live text commands even when microphone permission is denied or absent
      setMicAvailable(false);
    }
  }, [
    cleanupResources,
    connectionState,
    finalizeTranscriptStream,
    handleToolCall,
    playPcm24kChunk,
    stopOutputPlayback,
    upsertStreamingTranscript,
  ]);

  const stopSession = useCallback(() => {
    cleanupResources();
    setConnectionState('disconnected');
    setVoiceState('idle');
    setPendingCall(null);
    setAmbiguousContact(null);
  }, [cleanupResources]);

  const toggleMicMute = useCallback(() => {
    setIsMicMuted((prev) => !prev);
  }, []);

  const interruptAssistant = useCallback(() => {
    stopOutputPlayback();
    finalizeTranscriptStream('assistant');
    setVoiceState('listening');
  }, [finalizeTranscriptStream, stopOutputPlayback]);

  const sendTextCommand = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      const hint = detectLanguageHint(trimmed);
      if (hint) setDetectedLanguage(hint);

      // Add user entry immediately
      finalizeTranscriptStream('user');
      finalizeTranscriptStream('assistant');
      setTranscript((prev) => [
        ...prev,
        {
          id: makeId('tr-u'),
          role: 'user',
          text: trimmed,
          timestamp: Date.now(),
          languageHint: hint,
        },
      ]);

      // If not connected, auto-connect then send once open
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        await startSession();
        const waitForOpen = () =>
          new Promise<void>((resolve) => {
            let tries = 0;
            const timer = window.setInterval(() => {
              tries++;
              if (wsRef.current?.readyState === WebSocket.OPEN || tries > 30) {
                window.clearInterval(timer);
                resolve();
              }
            }, 150);
          });
        await waitForOpen();
      }

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        setVoiceState('thinking');
        wsRef.current.send(JSON.stringify({ type: 'text', text: trimmed }));
      }
    },
    [finalizeTranscriptStream, startSession]
  );

  const confirmPendingCall = useCallback(() => {
    const pending = pendingCallRef.current;
    if (!pending) return;
    setPendingCall(null);

    const res = executePhoneCall(pending.phoneNumber, pending.displayName);
    appendActionRecord({
      id: makeId('act'),
      toolName: 'callConfirmed',
      args: { name: pending.displayName, phoneNumber: pending.phoneNumber },
      status: res.status,
      executed: res.executed,
      platform: res.platform,
      summary: res.message,
      targetUrl: res.target,
      timestamp: Date.now(),
    });

    // Inform Gemini Live cleanly so Arushi acknowledges the real outcome
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'text',
          text: `[User confirmed call to ${pending.displayName} (${pending.phoneNumber}). Actual execution result: ${res.message}]`,
        })
      );
    }
  }, [appendActionRecord]);

  const cancelPendingCall = useCallback(() => {
    const pending = pendingCallRef.current;
    if (!pending) return;
    setPendingCall(null);
    const platform = detectBridgeEnvironment();
    appendActionRecord({
      id: makeId('act'),
      toolName: 'callCancelled',
      args: { name: pending.displayName, phoneNumber: pending.phoneNumber },
      status: 'cancelled',
      executed: false,
      platform,
      summary: `Call to ${pending.displayName} was cancelled.`,
      timestamp: Date.now(),
    });
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'text',
          text: `[User cancelled the pending call to ${pending.displayName}. Acknowledge briefly.]`,
        })
      );
    }
  }, [appendActionRecord]);

  const selectAmbiguousContact = useCallback(
    (contact: ContactEntry) => {
      setAmbiguousContact(null);
      if (confirmBeforeCallRef.current) {
        setPendingCall({
          id: makeId('pending'),
          type: 'call',
          displayName: contact.name,
          phoneNumber: contact.phoneNumber,
          relation: contact.relation,
          source: contact.source,
          reason: 'Selected from multiple matching contacts.',
          createdAt: Date.now(),
        });
        return;
      }

      const res = executePhoneCall(contact.phoneNumber, contact.name);
      appendActionRecord({
        id: makeId('act'),
        toolName: 'callContact',
        args: { selected: contact.name, phoneNumber: contact.phoneNumber },
        status: res.status,
        executed: res.executed,
        platform: res.platform,
        summary: res.message,
        targetUrl: res.target,
        contact,
        timestamp: Date.now(),
      });
    },
    [appendActionRecord]
  );

  const dismissAmbiguousContact = useCallback(() => {
    setAmbiguousContact(null);
  }, []);

  const clearTranscript = useCallback(() => {
    setTranscript([]);
  }, []);

  useEffect(() => {
    return () => {
      cleanupResources();
    };
  }, [cleanupResources]);

  return {
    connectionState,
    voiceState,
    isMicMuted,
    micAvailable,
    errorMessage,
    detectedLanguage,
    audioLevel,
    transcript,
    actionHistory,
    pendingCall,
    ambiguousContact,
    startSession,
    stopSession,
    toggleMicMute,
    interruptAssistant,
    sendTextCommand,
    confirmPendingCall,
    cancelPendingCall,
    selectAmbiguousContact,
    dismissAmbiguousContact,
    clearTranscript,
  };
}
