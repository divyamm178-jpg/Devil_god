import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Hand,
  Mic,
  MicOff,
  Phone,
  Send,
  Smartphone,
  Trash2,
  Users,
  Volume2,
} from 'lucide-react';
import { AcousticOrb } from './components/AcousticOrb.tsx';
import { ActionCard } from './components/ActionCard.tsx';
import { CallConfirmationBanner } from './components/CallConfirmationBanner.tsx';
import { ContactsView } from './components/ContactsView.tsx';
import { ActionsView } from './components/ActionsView.tsx';
import { BridgeView } from './components/BridgeView.tsx';
import { useGeminiLiveSession } from './hooks/useGeminiLiveSession.ts';
import { detectBridgeEnvironment } from './lib/nativeBridge.ts';
import {
  loadLocalContacts,
  loadSettings,
  saveLocalContacts,
  saveSettings,
  type AssistantSettings,
} from './lib/contacts.ts';
import type { ContactEntry } from './types/assistant.ts';

type ActiveTab = 'voice' | 'actions' | 'contacts' | 'bridge';

const NAV_ITEMS: Array<{ id: ActiveTab; label: string; Icon: typeof Mic }> = [
  { id: 'voice', label: 'Voice', Icon: Mic },
  { id: 'actions', label: 'Actions', Icon: Activity },
  { id: 'contacts', label: 'Contacts', Icon: Users },
  { id: 'bridge', label: 'Bridge', Icon: Smartphone },
];

const QUICK_PROMPTS = [
  'Hello Arushi',
  'Hindi mein baat karo',
  'Hinglish mein baat karo',
  'Talk to me in English',
  'WhatsApp kholo',
  'Open YouTube',
  'Open Chrome',
  'Mummy ko call karo',
  'Call 9876543210',
];

function formatVoiceStateLabel(
  connectionState: string,
  voiceState: string,
  isMicMuted: boolean
): string {
  if (connectionState === 'connecting') return 'Connecting to Arushi';
  if (connectionState === 'error') return 'Connection interrupted';
  if (connectionState !== 'connected') return 'Ready to talk';
  if (voiceState === 'speaking') return 'Arushi is speaking';
  if (voiceState === 'thinking') return 'Processing action';
  if (voiceState === 'interrupted') return 'Stopped — listening';
  if (isMicMuted) return 'Microphone muted';
  return 'Listening';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('voice');
  const [settings, setSettings] = useState<AssistantSettings>(() => loadSettings());
  const [contacts, setContacts] = useState<ContactEntry[]>(() => loadLocalContacts());
  const [draftText, setDraftText] = useState('');
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const bridgeEnv = useMemo(() => detectBridgeEnvironment(), []);

  const session = useGeminiLiveSession({
    confirmBeforeCall: settings.confirmBeforeCall,
    voiceName: settings.voiceName,
  });

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [session.transcript.length, session.pendingCall, session.ambiguousContact]);

  const handleUpdateSettings = (next: AssistantSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const handleAddContact = (entry: Omit<ContactEntry, 'id' | 'source'>) => {
    const created: ContactEntry = {
      ...entry,
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      source: 'local',
    };
    const next = [created, ...contacts];
    setContacts(next);
    saveLocalContacts(next);
  };

  const handleDeleteContact = (id: string) => {
    const next = contacts.filter((c) => c.id !== id);
    setContacts(next);
    saveLocalContacts(next);
  };

  const handleSendText = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draftText.trim();
    if (!text) return;
    setDraftText('');
    setActiveTab('voice');
    void session.sendTextCommand(text);
  };

  const handleQuickPrompt = (phrase: string) => {
    setActiveTab('voice');
    void session.sendTextCommand(phrase);
  };

  const isConnected = session.connectionState === 'connected';
  const isConnecting = session.connectionState === 'connecting';

  const statusLabel = formatVoiceStateLabel(
    session.connectionState,
    session.voiceState,
    session.isMicMuted
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#0E0E10] text-[#F5F3EE]">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 h-14 bg-[#0E0E10]/90 backdrop-blur-md border-b border-white/[0.08] pt-safe">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <a
            href="#voice"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('voice');
            }}
            className="font-display text-lg font-bold tracking-tight text-[#F5F3EE] whitespace-nowrap shrink-0"
          >
            Devil AI
          </a>

          {/* Zone 2: Clean single-line text navigation links */}
          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {NAV_ITEMS.map(({ id, label }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-[#E2583E] text-[#F5F3EE]'
                      : 'border-transparent text-[#9B978F] hover:text-[#F5F3EE]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() =>
                isConnected || isConnecting
                  ? session.stopSession()
                  : void session.startSession()
              }
              className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isConnected || isConnecting
                  ? 'bg-white/[0.09] hover:bg-white/[0.15] text-[#F5F3EE]'
                  : 'bg-[#E2583E] hover:bg-[#D14B32] text-[#FFF8F5]'
              }`}
            >
              {isConnected
                ? 'End session'
                : isConnecting
                  ? 'Connecting…'
                  : 'Start voice'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 md:pb-8 flex flex-col">
        {activeTab === 'voice' && (
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
            {/* Left Column: Arushi Acoustic Presence & Primary Controls */}
            <section className="lg:col-span-5 flex flex-col justify-between rounded-2xl bg-[#151519] border border-white/[0.08] p-6 sm:p-8">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl sm:text-[28px] font-semibold tracking-tight text-[#F5F3EE]">
                    Arushi
                  </h1>
                  <p className="mt-1 text-xs text-[#9B978F]">
                    {statusLabel}
                    <span className="mx-1.5 text-[#6E6A63]" aria-hidden="true">
                      ·
                    </span>
                    {bridgeEnv === 'browser' ? 'Browser mode' : 'Native bridge'}
                    {session.detectedLanguage !== 'Auto' && (
                      <>
                        <span className="mx-1.5 text-[#6E6A63]" aria-hidden="true">
                          ·
                        </span>
                        {session.detectedLanguage}
                      </>
                    )}
                  </p>
                </div>

                <span className="text-xs text-[#6E6A63] whitespace-nowrap shrink-0">
                  Auto language
                </span>
              </div>

              {/* Acoustic Orb Visualizer */}
              <div className="my-6 sm:my-8">
                <AcousticOrb
                  connectionState={session.connectionState}
                  voiceState={session.voiceState}
                  audioLevel={session.audioLevel}
                  isMicMuted={session.isMicMuted}
                />
              </div>

              {/* Error or Mic Notice */}
              {(session.errorMessage || session.micAvailable === false) && (
                <div className="mb-5 rounded-xl bg-[#1C1C22] border border-[#E2583E]/30 px-4 py-3 text-xs text-[#F5F3EE]/90 leading-relaxed">
                  {session.errorMessage
                    ? session.errorMessage
                    : 'Microphone access is unavailable. You can still type or tap any phrase on the right to hear Arushi respond with Gemini Live voice.'}
                </div>
              )}

              {/* Primary Tactile Voice Controls */}
              <div className="space-y-6">
                <div className="flex items-center justify-center gap-4">
                  {isConnected && (
                    <button
                      type="button"
                      onClick={session.toggleMicMute}
                      aria-label={session.isMicMuted ? 'Unmute microphone' : 'Mute microphone'}
                      className={`min-w-[52px] min-h-[52px] rounded-full flex items-center justify-center border transition-colors cursor-pointer ${
                        session.isMicMuted
                          ? 'bg-[#E2583E]/20 border-[#E2583E]/50 text-[#F07A62]'
                          : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/[0.1] text-[#F5F3EE]'
                      }`}
                    >
                      {session.isMicMuted ? (
                        <MicOff className="w-5 h-5" aria-hidden="true" />
                      ) : (
                        <Mic className="w-5 h-5" aria-hidden="true" />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      isConnected || isConnecting
                        ? session.stopSession()
                        : void session.startSession()
                    }
                    aria-label={isConnected ? 'End voice session' : 'Start voice session'}
                    className={`min-w-[68px] min-h-[68px] rounded-full flex items-center justify-center transition-transform active:scale-95 cursor-pointer ${
                      isConnected
                        ? 'bg-[#E2583E] hover:bg-[#D14B32] text-[#FFF8F5] shadow-lg shadow-[#E2583E]/25'
                        : 'bg-[#F5F3EE] hover:bg-white text-[#0E0E10] shadow-lg shadow-black/30'
                    }`}
                  >
                    {isConnected ? (
                      <Phone className="w-6 h-6 rotate-[135deg]" aria-hidden="true" />
                    ) : (
                      <Mic className="w-6 h-6" aria-hidden="true" />
                    )}
                  </button>

                  {isConnected && session.voiceState === 'speaking' && (
                    <button
                      type="button"
                      onClick={session.interruptAssistant}
                      aria-label="Stop Arushi speaking"
                      className="min-w-[52px] min-h-[52px] rounded-full flex items-center justify-center bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-[#F5F3EE] transition-colors cursor-pointer"
                    >
                      <Hand className="w-5 h-5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {/* Quick Natural Phrases */}
                <div className="pt-5 border-t border-white/[0.07]">
                  <p className="text-xs text-[#9B978F] mb-2.5">
                    Try a voice or tap command
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {QUICK_PROMPTS.map((phrase) => (
                      <button
                        key={phrase}
                        type="button"
                        onClick={() => handleQuickPrompt(phrase)}
                        className="min-h-[34px] px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] text-xs text-[#F5F3EE]/90 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        {phrase}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* Right Column: Live Transcript, Confirmation Banner & Composer */}
            <section className="lg:col-span-7 flex flex-col rounded-2xl bg-[#151519] border border-white/[0.08] overflow-hidden min-h-[460px] lg:min-h-[600px]">
              {/* Stream Header */}
              <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-4">
                <div className="flex items-center gap-2 text-xs text-[#9B978F]">
                  <Volume2 className="w-3.5 h-3.5 text-[#F07A62]" aria-hidden="true" />
                  <span className="font-medium text-[#F5F3EE]">Live conversation</span>
                  <span className="text-[#6E6A63]" aria-hidden="true">
                    ·
                  </span>
                  <span>Gemini Live audio</span>
                </div>

                {session.transcript.length > 0 && (
                  <button
                    type="button"
                    onClick={session.clearTranscript}
                    className="inline-flex items-center gap-1.5 text-xs text-[#9B978F] hover:text-[#F5F3EE] transition-colors cursor-pointer min-h-[32px] px-2"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Clear
                  </button>
                )}
              </div>

              {/* Scrollable Transcript Feed */}
              <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
                {session.transcript.length === 0 ? (
                  <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center px-4">
                    <p className="font-display text-xl font-medium text-[#F5F3EE] text-balance">
                      Speak naturally in Hindi, English, or Hinglish
                    </p>
                    <p className="mt-2.5 text-sm text-[#9B978F] max-w-md leading-relaxed">
                      Arushi detects your language automatically, switches mid-conversation, and runs supported actions like opening WhatsApp, YouTube, or placing confirmed calls.
                    </p>
                  </div>
                ) : (
                  session.transcript.map((entry) => {
                    if (entry.role === 'action' && entry.actionRecord) {
                      return <ActionCard key={entry.id} record={entry.actionRecord} />;
                    }

                    const isUser = entry.role === 'user';
                    return (
                      <div
                        key={entry.id}
                        className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                      >
                        <div className="flex items-center gap-2 text-[11px] text-[#6E6A63] mb-1 px-1">
                          <span className={isUser ? 'text-[#9B978F]' : 'text-[#F07A62]'}>
                            {isUser ? 'You' : 'Arushi'}
                          </span>
                          {entry.languageHint && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{entry.languageHint}</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {new Date(entry.timestamp).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <div
                          className={`max-w-[88%] sm:max-w-[80%] rounded-2xl px-4 py-2.5 text-[14.5px] leading-relaxed ${
                            isUser
                              ? 'bg-[#22222A] text-[#F5F3EE]'
                              : 'bg-[#0E0E10] border border-white/[0.07] text-[#F5F3EE]'
                          }`}
                        >
                          {entry.text}
                        </div>
                      </div>
                    );
                  })
                )}

                <CallConfirmationBanner
                  pendingCall={session.pendingCall}
                  ambiguousContact={session.ambiguousContact}
                  onConfirmCall={session.confirmPendingCall}
                  onCancelCall={session.cancelPendingCall}
                  onSelectContact={session.selectAmbiguousContact}
                  onDismissAmbiguous={session.dismissAmbiguousContact}
                />

                <div ref={transcriptEndRef} />
              </div>

              {/* Text Command Composer (same live Gemini session) */}
              <form
                onSubmit={handleSendText}
                className="p-3.5 border-t border-white/[0.08] bg-[#121216] flex items-center gap-2.5"
              >
                <input
                  type="text"
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  placeholder="Type a message or command (e.g. WhatsApp kholo, Call 9876543210)…"
                  className="flex-1 min-h-[44px] rounded-xl bg-[#0E0E10] border border-white/[0.1] px-4 text-sm text-[#F5F3EE] placeholder:text-[#6E6A63] focus:outline-none focus:border-[#E2583E]"
                />
                <button
                  type="submit"
                  disabled={!draftText.trim()}
                  aria-label="Send message to Arushi"
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-[#E2583E] hover:bg-[#D14B32] disabled:bg-white/[0.06] disabled:text-[#6E6A63] text-[#FFF8F5] flex items-center justify-center transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                </button>
              </form>
            </section>
          </div>
        )}

        {activeTab === 'actions' && (
          <ActionsView
            actionHistory={session.actionHistory}
            bridgeEnv={bridgeEnv}
            onRunCommand={handleQuickPrompt}
          />
        )}

        {activeTab === 'contacts' && (
          <ContactsView
            contacts={contacts}
            bridgeEnv={bridgeEnv}
            onAddContact={handleAddContact}
            onDeleteContact={handleDeleteContact}
            onTryCallVoice={handleQuickPrompt}
          />
        )}

        {activeTab === 'bridge' && (
          <BridgeView
            bridgeEnv={bridgeEnv}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0E0E10]/95 backdrop-blur-md border-t border-white/[0.08] pb-safe"
      >
        <div className="grid grid-cols-4 h-15 items-center">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active ? 'text-[#F07A62]' : 'text-[#9B978F]'
                }`}
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span className="text-[10px] font-medium tracking-tight">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
