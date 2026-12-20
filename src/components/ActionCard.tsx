import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  HelpCircle,
  Phone,
  Slash,
  XCircle,
} from 'lucide-react';
import type { ActionExecutionRecord, ActionStatus } from '../types/assistant.ts';

interface StatusMeta {
  label: string;
  colorClass: string;
  Icon: typeof CheckCircle2;
}

const STATUS_META: Record<ActionStatus, StatusMeta> = {
  executed: {
    label: 'Executed',
    colorClass: 'text-emerald-300',
    Icon: CheckCircle2,
  },
  awaiting_confirmation: {
    label: 'Awaiting confirmation',
    colorClass: 'text-amber-300',
    Icon: Clock,
  },
  ambiguous: {
    label: 'Clarification needed',
    colorClass: 'text-amber-300',
    Icon: HelpCircle,
  },
  not_found: {
    label: 'Not found',
    colorClass: 'text-[#F07A62]',
    Icon: AlertCircle,
  },
  not_installed: {
    label: 'Not installed',
    colorClass: 'text-[#F07A62]',
    Icon: Slash,
  },
  unsupported: {
    label: 'Unsupported in browser',
    colorClass: 'text-[#9B978F]',
    Icon: Slash,
  },
  blocked: {
    label: 'Blocked by device',
    colorClass: 'text-[#F07A62]',
    Icon: XCircle,
  },
  cancelled: {
    label: 'Cancelled',
    colorClass: 'text-[#9B978F]',
    Icon: XCircle,
  },
  invalid: {
    label: 'Invalid input',
    colorClass: 'text-[#F07A62]',
    Icon: AlertCircle,
  },
};

function isSafeHref(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return ['https:', 'http:', 'tel:', 'whatsapp:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

export function ActionCard({ record }: { record: ActionExecutionRecord }) {
  const meta = STATUS_META[record.status] ?? STATUS_META.invalid;
  const Icon = meta.Icon;
  const safeHref = isSafeHref(record.targetUrl) ? record.targetUrl : undefined;
  const isTel = safeHref?.startsWith('tel:');

  return (
    <div className="rounded-xl bg-[#151519] border border-white/[0.08] p-3.5 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Icon className={`w-4 h-4 shrink-0 ${meta.colorClass}`} aria-hidden="true" />
          <span className={`font-medium text-xs ${meta.colorClass}`}>{meta.label}</span>
          <span className="text-[#6E6A63]" aria-hidden="true">
            ·
          </span>
          <span className="font-mono text-xs text-[#9B978F] truncate">{record.toolName}</span>
        </div>
        <span className="text-[11px] font-mono tabular-nums text-[#6E6A63] shrink-0">
          {new Date(record.timestamp).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })}
        </span>
      </div>

      <p className="mt-2 text-[#F5F3EE]/90 leading-relaxed text-[13.5px]">{record.summary}</p>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9B978F]">
        <div className="flex items-center gap-1.5">
          <span>
            {record.platform === 'android-webview'
              ? 'Android bridge'
              : record.platform === 'capacitor'
                ? 'Capacitor native'
                : 'Browser fallback'}
          </span>
        </div>

        {safeHref && (
          <a
            href={safeHref}
            target={isTel ? undefined : '_blank'}
            rel={isTel ? undefined : 'noopener noreferrer'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[#F5F3EE] font-medium transition-colors whitespace-nowrap shrink-0 min-h-[34px]"
          >
            {isTel ? (
              <>
                <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                Dial now
              </>
            ) : (
              <>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                Open link
              </>
            )}
          </a>
        )}
      </div>
    </div>
  );
}
