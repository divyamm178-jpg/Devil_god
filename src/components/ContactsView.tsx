import { useState } from 'react';
import { Phone, Plus, Trash2, UserPlus } from 'lucide-react';
import type { BridgeEnvironment, ContactEntry } from '../types/assistant.ts';
import {
  formatPhoneForDisplay,
  sanitizePhoneNumber,
} from '../lib/contacts.ts';

interface ContactsViewProps {
  contacts: ContactEntry[];
  bridgeEnv: BridgeEnvironment;
  onAddContact: (contact: Omit<ContactEntry, 'id' | 'source'>) => void;
  onDeleteContact: (id: string) => void;
  onTryCallVoice: (phrase: string) => void;
}

export function ContactsView({
  contacts,
  bridgeEnv,
  onAddContact,
  onDeleteContact,
  onTryCallVoice,
}: ContactsViewProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [relation, setRelation] = useState('');
  const [aliases, setAliases] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('Enter a contact name.');
      return;
    }
    const cleanPhone = sanitizePhoneNumber(phone);
    if (!cleanPhone) {
      setFormError('Enter a valid phone number (7–15 digits, optional + country code).');
      return;
    }

    const parsedAliases = aliases
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean);

    onAddContact({
      name: trimmedName,
      phoneNumber: cleanPhone,
      relation: relation.trim() || undefined,
      aliases: parsedAliases,
    });

    setName('');
    setPhone('');
    setRelation('');
    setAliases('');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Add Contact Form */}
      <section className="lg:col-span-5 rounded-2xl bg-[#151519] border border-white/[0.08] p-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <UserPlus className="w-4 h-4 text-[#F07A62]" aria-hidden="true" />
          <h2 className="font-display text-lg font-semibold text-[#F5F3EE]">
            Add local contact
          </h2>
        </div>
        <p className="mt-2 text-sm text-[#9B978F] leading-relaxed">
          {bridgeEnv === 'browser'
            ? 'Standard browsers cannot read your phone address book directly. Contacts saved here stay in your browser so you can test natural calling commands like “Mummy ko call karo” or “Call Rahul”.'
            : 'Native Android bridge detected. Arushi searches your device contacts first and falls back to this local list when needed.'}
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="contact-name" className="block text-xs font-medium text-[#9B978F] mb-1.5">
              Name
            </label>
            <input
              id="contact-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Mom, Rahul Sharma"
              className="w-full min-h-[44px] rounded-xl bg-[#0E0E10] border border-white/[0.1] px-3.5 text-sm text-[#F5F3EE] placeholder:text-[#6E6A63] focus:outline-none focus:border-[#E2583E]"
            />
          </div>

          <div>
            <label htmlFor="contact-phone" className="block text-xs font-medium text-[#9B978F] mb-1.5">
              Phone number
            </label>
            <input
              id="contact-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g. +91 98765 43210"
              className="w-full min-h-[44px] rounded-xl bg-[#0E0E10] border border-white/[0.1] px-3.5 text-sm font-mono tabular-nums text-[#F5F3EE] placeholder:text-[#6E6A63] focus:outline-none focus:border-[#E2583E]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="contact-relation" className="block text-xs font-medium text-[#9B978F] mb-1.5">
                Relation (optional)
              </label>
              <input
                id="contact-relation"
                type="text"
                value={relation}
                onChange={(e) => setRelation(e.target.value)}
                placeholder="Mother, Brother"
                className="w-full min-h-[44px] rounded-xl bg-[#0E0E10] border border-white/[0.1] px-3.5 text-sm text-[#F5F3EE] placeholder:text-[#6E6A63] focus:outline-none focus:border-[#E2583E]"
              />
            </div>

            <div>
              <label htmlFor="contact-aliases" className="block text-xs font-medium text-[#9B978F] mb-1.5">
                Aliases (comma-separated)
              </label>
              <input
                id="contact-aliases"
                type="text"
                value={aliases}
                onChange={(e) => setAliases(e.target.value)}
                placeholder="Mummy, Maa, Amma"
                className="w-full min-h-[44px] rounded-xl bg-[#0E0E10] border border-white/[0.1] px-3.5 text-sm text-[#F5F3EE] placeholder:text-[#6E6A63] focus:outline-none focus:border-[#E2583E]"
              />
            </div>
          </div>

          {formError && (
            <p className="text-xs text-[#F07A62]" role="alert">
              {formError}
            </p>
          )}

          <button
            type="submit"
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#E2583E] hover:bg-[#D14B32] text-[#FFF8F5] text-sm font-semibold transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Save contact
          </button>
        </form>
      </section>

      {/* Saved Contacts Directory */}
      <section className="lg:col-span-7">
        <div className="flex items-baseline justify-between gap-4 pb-3 border-b border-white/[0.08]">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F5F3EE]">
              Saved local contacts
            </h2>
            <p className="mt-0.5 text-xs text-[#9B978F]">
              {contacts.length} {contacts.length === 1 ? 'contact' : 'contacts'} · Stored only in this browser
            </p>
          </div>
        </div>

        {contacts.length === 0 ? (
          <div className="py-12 text-center border-b border-white/[0.06]">
            <p className="text-sm text-[#F5F3EE]/85 font-medium">No contacts saved yet</p>
            <p className="mt-1.5 text-xs text-[#9B978F] max-w-sm mx-auto leading-relaxed">
              Add a contact like Mom (with aliases Mummy, Maa) or Rahul to test safe voice calling and ambiguity detection. Direct phone numbers like “Call 9876543210” always work right away.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-white/[0.07]">
            {contacts.map((contact) => (
              <li
                key={contact.id}
                className="py-4 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-[15px] font-medium text-[#F5F3EE]">
                      {contact.name}
                    </span>
                    {contact.relation && (
                      <span className="text-xs text-[#9B978F]">· {contact.relation}</span>
                    )}
                  </div>
                  <div className="mt-0.5 text-sm font-mono tabular-nums text-[#9B978F]">
                    {formatPhoneForDisplay(contact.phoneNumber)}
                  </div>
                  {contact.aliases.length > 0 && (
                    <div className="mt-1 text-xs text-[#6E6A63]">
                      Aliases: {contact.aliases.join(', ')}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onTryCallVoice(`Call ${contact.name}`)}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-[#F5F3EE] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Phone className="w-3.5 h-3.5 text-[#F07A62]" aria-hidden="true" />
                    Call
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteContact(contact.id)}
                    aria-label={`Delete ${contact.name}`}
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-[#6E6A63] hover:text-[#F07A62] hover:bg-white/[0.05] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
