import { Phone, PhoneOff, Users, X } from 'lucide-react';
import type {
  AmbiguousContactAction,
  ContactEntry,
  PendingCallAction,
} from '../types/assistant.ts';
import { formatPhoneForDisplay } from '../lib/contacts.ts';

interface CallConfirmationBannerProps {
  pendingCall: PendingCallAction | null;
  ambiguousContact: AmbiguousContactAction | null;
  onConfirmCall: () => void;
  onCancelCall: () => void;
  onSelectContact: (contact: ContactEntry) => void;
  onDismissAmbiguous: () => void;
}

export function CallConfirmationBanner({
  pendingCall,
  ambiguousContact,
  onConfirmCall,
  onCancelCall,
  onSelectContact,
  onDismissAmbiguous,
}: CallConfirmationBannerProps) {
  if (!pendingCall && !ambiguousContact) return null;

  if (pendingCall) {
    return (
      <div
        role="region"
        aria-label="Confirm phone call"
        className="rounded-2xl bg-[#1C1C22] border border-[#E2583E]/40 p-4 shadow-lg shadow-black/30"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#F07A62]">Confirm call</p>
            <h3 className="mt-0.5 text-base font-semibold text-[#F5F3EE] truncate">
              {pendingCall.displayName}
            </h3>
            <p className="mt-0.5 text-sm font-mono tabular-nums text-[#9B978F]">
              {formatPhoneForDisplay(pendingCall.phoneNumber)}
            </p>
            <p className="mt-1.5 text-xs text-[#9B978F]">
              Tap confirm below or say “Yes, call” / “Haan call karo” out loud.
            </p>
          </div>
          <div className="w-10 h-10 rounded-full bg-[#E2583E]/15 flex items-center justify-center shrink-0">
            <Phone className="w-4 h-4 text-[#F07A62]" aria-hidden="true" />
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2.5">
          <button
            type="button"
            onClick={onConfirmCall}
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#E2583E] hover:bg-[#D14B32] text-[#FFF8F5] text-sm font-semibold transition-colors whitespace-nowrap px-4 cursor-pointer"
          >
            <Phone className="w-4 h-4" aria-hidden="true" />
            Call now
          </button>
          <button
            type="button"
            onClick={onCancelCall}
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] text-[#F5F3EE] text-sm font-medium transition-colors whitespace-nowrap px-4 cursor-pointer"
          >
            <PhoneOff className="w-4 h-4" aria-hidden="true" />
            Cancel
          </button>
        </div>
      </div>
    );
  }

  if (ambiguousContact) {
    return (
      <div
        role="region"
        aria-label="Choose matching contact"
        className="rounded-2xl bg-[#1C1C22] border border-amber-400/35 p-4 shadow-lg shadow-black/30"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-medium text-amber-300">
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              Multiple contacts match “{ambiguousContact.query}”
            </div>
            <p className="mt-1 text-xs text-[#9B978F]">
              Select the exact person you want to call. Arushi will never guess.
            </p>
          </div>
          <button
            type="button"
            onClick={onDismissAmbiguous}
            aria-label="Dismiss contact picker"
            className="min-w-[40px] min-h-[40px] -m-1.5 flex items-center justify-center rounded-lg text-[#9B978F] hover:text-[#F5F3EE] hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-3 flex flex-col gap-2">
          {ambiguousContact.matches.map((contact) => (
            <button
              key={contact.id}
              type="button"
              onClick={() => onSelectContact(contact)}
              className="w-full min-h-[48px] flex items-center justify-between gap-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] px-3.5 py-2.5 text-left transition-colors cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#F5F3EE] truncate">
                  {contact.name}
                </div>
                <div className="text-xs font-mono tabular-nums text-[#9B978F]">
                  {formatPhoneForDisplay(contact.phoneNumber)}
                  {contact.relation ? ` · ${contact.relation}` : ''}
                </div>
              </div>
              <Phone className="w-4 h-4 text-[#F07A62] shrink-0" aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>
    );
  }

  return null;
}
