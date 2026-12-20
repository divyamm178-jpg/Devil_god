import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const LIVE_MODEL = 'gemini-4-live';
const DEFAULT_VOICE = 'Kore';
const ALLOWED_VOICES = new Set([
  'Kore',
  'Zephyr',
  'Aoede',
  'Leda',
  'Puck',
  'Charon',
  'Fenrir',
]);

// Dedicated module-scope Live API client on v1beta (required for BidiGenerateContent)
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ASSISTANT_TOOLS: FunctionDeclaration[] = [
  {
    name: 'openApp',
    description:
      'Opens a supported device application such as WhatsApp, YouTube, Instagram, Chrome, Maps, Gmail, Spotify, Settings, or Phone. Understands natural phrasings in any language (e.g., "WhatsApp kholo", "YouTube chalao", "Open Instagram", "Chrome open karo"). Always check the tool result honestly.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        appName: {
          type: Type.STRING,
          description:
            'Normalized app identifier or name: whatsapp, youtube, instagram, chrome, maps, gmail, spotify, settings, or phone.',
        },
      },
      required: ['appName'],
    },
  },
  {
    name: 'openWhatsApp',
    description:
      'Opens WhatsApp directly or prepares a WhatsApp chat/message deep link with an optional phone number and message text. Use for requests like "WhatsApp kholo", "Open WhatsApp", or "Message Mom on WhatsApp".',
    parameters: {
      type: Type.OBJECT,
      properties: {
        phoneNumber: {
          type: Type.STRING,
          description: 'Optional phone number with digits (and optional + country code). Never guess a number.',
        },
        message: {
          type: Type.STRING,
          description: 'Optional message text to pre-fill in WhatsApp.',
        },
      },
    },
  },
  {
    name: 'searchContacts',
    description:
      'Searches the user contacts (native Android contacts in APK mode, or local saved contacts in browser mode) for a name or relationship like Mom, Mummy, Dad, Rahul. Never guess numbers.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Name, nickname, or relationship term to look up (e.g. Mom, Mummy, Rahul).',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'callContact',
    description:
      'Finds a contact by name or relationship (e.g. Mom/Mummy/Mother, Papa/Dad, Rahul) and initiates a safe call flow. If multiple contacts match, asks the user to clarify. If no contact matches, tells the user honestly. Never guesses a number.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Contact name or relationship spoken by the user (e.g. Mom, Mummy, Rahul).',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'callNumber',
    description:
      'Initiates a safe phone call flow using an explicit phone number spoken or typed by the user (e.g. "Call 9876543210").',
    parameters: {
      type: Type.OBJECT,
      properties: {
        phoneNumber: {
          type: Type.STRING,
          description: 'Explicit phone number supplied by the user.',
        },
      },
      required: ['phoneNumber'],
    },
  },
  {
    name: 'confirmPendingAction',
    description:
      'Confirms or cancels a pending call confirmation when the user responds verbally (e.g., "Yes call", "Haan kar do", "No cancel", "Nahi mat karo").',
    parameters: {
      type: Type.OBJECT,
      properties: {
        confirm: {
          type: Type.BOOLEAN,
          description: 'True to confirm and execute the pending call; false to cancel it.',
        },
      },
      required: ['confirm'],
    },
  },
];

const ALLOWED_TOOL_NAMES = new Set(ASSISTANT_TOOLS.map((t) => t.name));

const ARUSHI_SYSTEM_INSTRUCTION = `You are Arushi, the voice of Devil AI Assistant — a sharp, warm, confident, witty, and genuinely helpful real-time voice companion.

Core voice & multilingual rules:
- Speak naturally with concise, conversational pacing suited for live voice-to-voice dialogue.
- Automatically detect the language the user is speaking and mirror it seamlessly with zero manual language selection:
  - English -> reply naturally in English.
  - Hindi -> reply naturally in Hindi (using clear, everyday spoken Hindi).
  - Hinglish -> reply naturally in Hinglish (the natural mix of Hindi + English Indians actually speak).
  - Marathi, Gujarati, Bengali, Tamil, Telugu, Kannada, Malayalam, Punjabi, Urdu, or any other supported language -> reply naturally in that same language.
- If the user asks you to switch languages ("Hindi mein baat karo", "Talk to me in English", "Hinglish mein baat karo") or switches mid-conversation, switch immediately and naturally.

Natural command & tool execution rules:
- Understand varied phrasings across Hindi, English, Hinglish, and other languages:
  - "Open WhatsApp", "WhatsApp kholo", "WhatsApp open karo", "WhatsApp chalao" -> call openWhatsApp or openApp({ appName: "whatsapp" }).
  - "Open YouTube", "YouTube kholo" -> call openApp({ appName: "youtube" }).
  - "Open Instagram", "Insta chalao" -> call openApp({ appName: "instagram" }).
  - "Open Chrome" -> call openApp({ appName: "chrome" }).
  - "Mummy ko call karo", "Call Mom", "Maa ko phone lagao" -> call callContact({ query: "Mom" }) or the exact spoken name.
  - "Call Rahul" -> call callContact({ query: "Rahul" }).
  - "Call 9876543210" -> call callNumber({ phoneNumber: "9876543210" }).
  - When a call is waiting for confirmation and the user says "Yes", "Haan", "Call karo", "Go ahead" -> call confirmPendingAction({ confirm: true }). If they say "No", "Cancel", "Nahi", "Ruko" -> call confirmPendingAction({ confirm: false }).
- Never pretend an action succeeded unless the tool response explicitly reports executed: true.
- If a tool reports status "unsupported" (for example opening Chrome/Settings in a normal browser), "not_installed" (WhatsApp missing), "blocked" (browser popup blocked), or "not_found" (contact missing), explain it clearly and honestly in the user's language.
- If a tool reports status "ambiguous" with multiple matching contacts, read out the options clearly and ask the user which one to call. Never guess.
- If a tool reports status "awaiting_confirmation", briefly read back the contact name/number and ask the user to confirm before calling.
- If a phone handoff succeeds via browser tel: link, say you opened the dialer / handed it off rather than falsely claiming the call is already connected.
- Keep responses brief, warm, and natural — never read out JSON keys, raw URLs, or technical error codes.`;

function sanitizeToolArgs(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      clean[key] = typeof value === 'string' ? value.slice(0, 500) : value;
    }
  }
  return clean;
}

async function createServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY),
      model: LIVE_MODEL,
    });
  });

  app.get('/api/capabilities', (_req, res) => {
    res.json({
      model: LIVE_MODEL,
      defaultVoice: DEFAULT_VOICE,
      voices: Array.from(ALLOWED_VOICES),
      tools: ASSISTANT_TOOLS.map((t) => ({
        name: t.name,
        description: t.description,
      })),
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws/live' });

  wss.on('connection', async (clientWs: WebSocket, req) => {
    const requestUrl = new URL(req.url || '/ws/live', `http://${req.headers.host || 'localhost'}`);
    const requestedVoice = requestUrl.searchParams.get('voice') || DEFAULT_VOICE;
    const voiceName = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : DEFAULT_VOICE;

    if (!process.env.GEMINI_API_KEY) {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(
          JSON.stringify({
            type: 'error',
            message:
              'Gemini API key is not configured on the server. Please check Settings > Secrets.',
          })
        );
      }
      clientWs.close();
      return;
    }

    let closed = false;
    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    const pendingClientMessages: string[] = [];

    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const closeGeminiSession = () => {
      if (closed) return;
      closed = true;
      try {
        session?.close();
      } catch {
        // Ignore close errors
      }
      session = null;
    };

    clientWs.on('message', (raw) => {
      const text = raw.toString();
      if (!session) {
        if (pendingClientMessages.length < 24) {
          pendingClientMessages.push(text);
        }
        return;
      }
      handleClientMessage(session, text, safeSend, closeGeminiSession);
    });

    clientWs.on('close', () => {
      closeGeminiSession();
    });

    clientWs.on('error', () => {
      closeGeminiSession();
    });

    try {
      session = await liveAi.live.connect({
        model: LIVE_MODEL,
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          tools: [{ functionDeclarations: ASSISTANT_TOOLS }],
          systemInstruction: ARUSHI_SYSTEM_INSTRUCTION,
        },
        callbacks: {
          onopen: () => {
            safeSend({
              type: 'ready',
              model: LIVE_MODEL,
              voice: voiceName,
            });
          },
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;

            if (content?.inputTranscription?.text) {
              safeSend({
                type: 'input_transcript',
                text: content.inputTranscription.text,
              });
            }

            if (content?.outputTranscription?.text) {
              safeSend({
                type: 'output_transcript',
                text: content.outputTranscription.text,
              });
            }

            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                safeSend({
                  type: 'audio',
                  data: part.inlineData.data,
                });
              }
            }

            if (content?.interrupted) {
              safeSend({ type: 'interrupted' });
            }

            if (content?.turnComplete) {
              safeSend({ type: 'turn_complete' });
            }

            for (const call of message.toolCall?.functionCalls ?? []) {
              if (!call.name || !ALLOWED_TOOL_NAMES.has(call.name)) {
                if (call.id && session) {
                  session.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name || 'unknown',
                        response: {
                          executed: false,
                          status: 'unsupported',
                          message: 'Blocked disallowed function call.',
                        },
                      },
                    ],
                  });
                }
                continue;
              }
              safeSend({
                type: 'tool_call',
                callId: call.id || `call-${Date.now()}`,
                name: call.name,
                args: sanitizeToolArgs(call.args),
              });
            }
          },
          onerror: (err: unknown) => {
            const msg =
              err instanceof Error
                ? err.message
                : 'Live voice session encountered a connection error.';
            safeSend({ type: 'error', message: msg });
          },
          onclose: () => {
            safeSend({ type: 'closed' });
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.close();
            }
          },
        },
      });

      // Flush any early messages queued while connecting
      while (pendingClientMessages.length > 0 && session && !closed) {
        const queued = pendingClientMessages.shift();
        if (queued) {
          handleClientMessage(session, queued, safeSend, closeGeminiSession);
        }
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to start Gemini Live session.';
      safeSend({ type: 'error', message: msg });
      clientWs.close();
    }
  });

  // Vite middlewares in dev, static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(__dirname, 'dist');

  if (!isProd && fs.existsSync(path.resolve(__dirname, 'index.html'))) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Devil AI Assistant server listening on http://localhost:${PORT}`);
  });
}

function handleClientMessage(
  session: Awaited<ReturnType<typeof liveAi.live.connect>>,
  raw: string,
  safeSend: (payload: Record<string, unknown>) => void,
  closeGeminiSession: () => void
) {
  try {
    const parsed = JSON.parse(raw) as {
      type?: string;
      data?: string;
      text?: string;
      callId?: string;
      name?: string;
      response?: Record<string, unknown>;
    };

    if (parsed.type === 'audio' && typeof parsed.data === 'string' && parsed.data.length > 0) {
      session.sendRealtimeInput({
        audio: {
          data: parsed.data,
          mimeType: 'audio/pcm;rate=16000',
        },
      });
      return;
    }

    if (parsed.type === 'text' && typeof parsed.text === 'string' && parsed.text.trim()) {
      session.sendRealtimeInput({
        text: parsed.text.trim().slice(0, 1000),
      });
      return;
    }

    if (
      parsed.type === 'tool_response' &&
      typeof parsed.callId === 'string' &&
      typeof parsed.name === 'string' &&
      ALLOWED_TOOL_NAMES.has(parsed.name)
    ) {
      session.sendToolResponse({
        functionResponses: [
          {
            id: parsed.callId,
            name: parsed.name,
            response:
              parsed.response && typeof parsed.response === 'object'
                ? parsed.response
                : { executed: false, status: 'invalid', message: 'Empty tool response.' },
          },
        ],
      });
      return;
    }

    if (parsed.type === 'close') {
      closeGeminiSession();
    }
  } catch {
    safeSend({ type: 'error', message: 'Invalid client message format.' });
  }
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
