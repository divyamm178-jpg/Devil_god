import { ArrowUpRight } from 'lucide-react';
import type { ActionExecutionRecord, BridgeEnvironment } from '../types/assistant.ts';
import { SAFE_APPS } from '../lib/nativeBridge.ts';
import { ActionCard } from './ActionCard.tsx';

interface ActionsViewProps {
  actionHistory: ActionExecutionRecord[];
  bridgeEnv: BridgeEnvironment;
  onRunCommand: (phrase: string) => void;
}

export function ActionsView({
  actionHistory,
  bridgeEnv,
  onRunCommand,
}: ActionsViewProps) {
  return (
    <div className="space-y-10">
      {/* Safe App & Command Catalog */}
      <section>
        <div className="pb-3 border-b border-white/[0.08]">
          <h2 className="font-display text-lg font-semibold text-[#F5F3EE]">
            Allowed safe actions
          </h2>
          <p className="mt-1 text-sm text-[#9B978F]">
            Arushi only runs predefined, validated functions — never arbitrary scripts. Tap any phrase below to send it into the live Gemini session.
          </p>
        </div>

        <div className="mt-4 divide-y divide-white/[0.06]">
          {SAFE_APPS.map((app) => {
            const supportedHere =
              bridgeEnv !== 'browser' ? true : app.browserSupported;
            return (
              <div
                key={app.id}
                className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 max-w-xl">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <h3 className="text-[15px] font-medium text-[#F5F3EE]">
                      {app.label}
                    </h3>
                    <span className="text-xs text-[#6E6A63]">·</span>
                    <span
                      className={`text-xs ${
                        supportedHere ? 'text-emerald-300' : 'text-[#9B978F]'
                      }`}
                    >
                      {supportedHere
                        ? bridgeEnv === 'browser'
                          ? 'Web fallback available'
                          : 'Native launch supported'
                        : 'Requires Android APK bridge'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#9B978F] leading-relaxed">
                    {app.description}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {app.sampleCommands.slice(0, 2).map((phrase) => (
                    <button
                      key={phrase}
                      type="button"
                      onClick={() => onRunCommand(phrase)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg bg-[#151519] hover:bg-[#1C1C22] border border-white/[0.08] text-xs font-medium text-[#F5F3EE] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {phrase}
                      <ArrowUpRight className="w-3 h-3 text-[#F07A62]" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Session Execution Log */}
      <section>
        <div className="pb-3 border-b border-white/[0.08]">
          <h2 className="font-display text-lg font-semibold text-[#F5F3EE]">
            Execution history
          </h2>
          <p className="mt-1 text-xs text-[#9B978F]">
            {actionHistory.length}{' '}
            {actionHistory.length === 1 ? 'action' : 'actions'} in this session · Reported strictly as executed by the device
          </p>
        </div>

        {actionHistory.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm text-[#9B978F]">
              No actions have been triggered yet. Ask Arushi to open WhatsApp, YouTube, or make a call.
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {actionHistory.map((record) => (
              <ActionCard key={record.id} record={record} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
