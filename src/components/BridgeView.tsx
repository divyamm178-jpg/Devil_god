import { useState } from 'react';
import { Check, Copy, Shield, Smartphone } from 'lucide-react';
import type { BridgeEnvironment } from '../types/assistant.ts';
import type { AssistantSettings } from '../lib/contacts.ts';

interface BridgeViewProps {
  bridgeEnv: BridgeEnvironment;
  settings: AssistantSettings;
  onUpdateSettings: (next: AssistantSettings) => void;
}

const VOICE_OPTIONS = [
  { id: 'Kore', label: 'Kore', note: 'Warm and natural (default for Arushi)' },
  { id: 'Zephyr', label: 'Zephyr', note: 'Bright and energetic' },
  { id: 'Aoede', label: 'Aoede', note: 'Calm and expressive' },
  { id: 'Leda', label: 'Leda', note: 'Gentle conversational tone' },
  { id: 'Puck', label: 'Puck', note: 'Lively and playful' },
];

const BRIDGE_CONTRACT_SNIPPET = `// Android WebView Kotlin bridge registration:
webView.addJavascriptInterface(DevilBridge(this), "DevilNativeBridge")

// Methods checked by the web app:
interface DevilNativeBridge {
  isAppInstalled(packageName: String): Boolean
  launchApp(packageName: String, scheme: String?): String // "ok" or reason
  openWhatsApp(phoneNumber: String, message: String): String
  makePhoneCall(phoneNumber: String): String // requires CALL_PHONE permission
  lookupContacts(query: String): String // JSON array of contacts
}`;

export function BridgeView({
  bridgeEnv,
  settings,
  onUpdateSettings,
}: BridgeViewProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(BRIDGE_CONTRACT_SNIPPET);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      <div className="lg:col-span-6 space-y-6">
        {/* Runtime Environment */}
        <section className="rounded-2xl bg-[#151519] border border-white/[0.08] p-5 sm:p-6">
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-4 h-4 text-[#F07A62]" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold text-[#F5F3EE]">
              Detected runtime
            </h2>
          </div>

          <div className="mt-4 divide-y divide-white/[0.06] text-sm">
            <div className="py-3 flex items-center justify-between gap-4">
              <span className="text-[#9B978F]">Platform mode</span>
              <span className="font-medium text-[#F5F3EE]">
                {bridgeEnv === 'android-webview'
                  ? 'Android WebView Bridge'
                  : bridgeEnv === 'capacitor'
                    ? 'Capacitor Native Wrapper'
                    : 'Standard Web Browser'}
              </span>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <span className="text-[#9B978F]">Direct native intents</span>
              <span className={bridgeEnv === 'browser' ? 'text-[#9B978F]' : 'text-emerald-300'}>
                {bridgeEnv === 'browser' ? 'Unavailable (safe web fallback)' : 'Connected'}
              </span>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <span className="text-[#9B978F]">Device contacts access</span>
              <span className={bridgeEnv === 'browser' ? 'text-[#9B978F]' : 'text-emerald-300'}>
                {bridgeEnv === 'browser' ? 'Local saved contacts only' : 'Native bridge'}
              </span>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <span className="text-[#9B978F]">Voice engine</span>
              <span className="text-[#F5F3EE]">Gemini Live (native audio)</span>
            </div>
          </div>
        </section>

        {/* Safety & Voice Settings */}
        <section className="rounded-2xl bg-[#151519] border border-white/[0.08] p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <Shield className="w-4 h-4 text-[#F07A62]" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold text-[#F5F3EE]">
              Safety & voice preferences
            </h2>
          </div>

          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#F5F3EE]">Confirm before calling</p>
              <p className="mt-1 text-xs text-[#9B978F] leading-relaxed">
                Ask for confirmation before launching a phone call by voice or tap. Prevents accidental dials from unclear speech matches.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.confirmBeforeCall}
              aria-label="Confirm before calling"
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  confirmBeforeCall: !settings.confirmBeforeCall,
                })
              }
              className={`relative shrink-0 w-12 h-7 rounded-full transition-colors cursor-pointer ${
                settings.confirmBeforeCall ? 'bg-[#E2583E]' : 'bg-white/[0.15]'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-[#FFF8F5] transition-transform ${
                  settings.confirmBeforeCall ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="pt-4 border-t border-white/[0.07]">
            <label
              htmlFor="voice-select"
              className="block text-sm font-medium text-[#F5F3EE] mb-1.5"
            >
              Arushi preset voice
            </label>
            <p className="text-xs text-[#9B978F] mb-3">
              Used for true Gemini Live voice-to-voice responses across Hindi, English, Hinglish, and all supported languages. Takes effect on your next session start.
            </p>
            <select
              id="voice-select"
              value={settings.voiceName}
              onChange={(e) =>
                onUpdateSettings({ ...settings, voiceName: e.target.value })
              }
              className="w-full min-h-[44px] rounded-xl bg-[#0E0E10] border border-white/[0.1] px-3.5 text-sm text-[#F5F3EE] focus:outline-none focus:border-[#E2583E]"
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label} — {v.note}
                </option>
              ))}
            </select>
          </div>
        </section>
      </div>

      {/* Android APK Bridge Contract */}
      <section className="lg:col-span-6 rounded-2xl bg-[#151519] border border-white/[0.08] p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F5F3EE]">
              Android APK bridge contract
            </h2>
            <p className="mt-1 text-xs text-[#9B978F] leading-relaxed">
              When packaging Devil AI as an Android APK (WebView or Capacitor), attach this interface to unlock native app launching, WhatsApp installation checks, contact lookup, and direct calls.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-[#F5F3EE] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Copy
              </>
            )}
          </button>
        </div>

        <pre className="mt-4 overflow-x-auto rounded-xl bg-[#0E0E10] border border-white/[0.07] p-4 text-xs font-mono text-[#F5F3EE]/85 leading-relaxed">
          <code>{BRIDGE_CONTRACT_SNIPPET}</code>
        </pre>

        <div className="mt-5 pt-4 border-t border-white/[0.07] space-y-2 text-xs text-[#9B978F] leading-relaxed">
          <p className="text-[#F5F3EE] font-medium">Supported multilingual auto-detection</p>
          <p>
            Hindi, English, Hinglish, Marathi, Gujarati, Bengali, Tamil, Telugu, Kannada, Malayalam, Punjabi, Urdu, and any other language supported by Gemini Live. No manual language selector is required.
          </p>
        </div>
      </section>
    </div>
  );
}
