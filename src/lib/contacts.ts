import type { ContactEntry } from '../types/assistant.ts';

const CONTACTS_STORAGE_KEY = 'devil_ai_local_contacts_v1';
const SETTINGS_STORAGE_KEY = 'devil_ai_settings_v1';

export interface AssistantSettings {
  confirmBeforeCall: boolean;
  voiceName: string;
}

export const DEFAULT_SETTINGS: AssistantSettings = {
  confirmBeforeCall: true,
  voiceName: 'Kore',
};

export function loadSettings(): AssistantSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AssistantSettings>;
    return {
      confirmBeforeCall:
        typeof parsed.confirmBeforeCall === 'boolean'
          ? parsed.confirmBeforeCall
          : DEFAULT_SETTINGS.confirmBeforeCall,
      voiceName:
        typeof parsed.voiceName === 'string' && parsed.voiceName.trim()
          ? parsed.voiceName.trim()
          : DEFAULT_SETTINGS.voiceName,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AssistantSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function sanitizePhoneNumber(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^[+]?[0-9\s\-().]{7,20}$/.test(trimmed)) return null;
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  return hasPlus ? `+${digits}` : digits;
}

export function formatPhoneForDisplay(phone: string): string {
  const cleaned = sanitizePhoneNumber(phone);
  if (!cleaned) return phone;
  if (cleaned.startsWith('+91') && cleaned.length === 13) {
    return `+91 ${cleaned.slice(3, 8)} ${cleaned.slice(8)}`;
  }
  if (cleaned.length === 10) {
    return `${cleaned.slice(0, 5)} ${cleaned.slice(5)}`;
  }
  return cleaned;
}

export function loadLocalContacts(): ContactEntry[] {
  try {
    const raw = window.localStorage.getItem(CONTACTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ContactEntry =>
          item &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          typeof item.phoneNumber === 'string'
      )
      .map((item) => ({
        ...item,
        aliases: Array.isArray(item.aliases) ? item.aliases.filter((a) => typeof a === 'string') : [],
        source: 'local' as const,
      }));
  } catch {
    return [];
  }
}

export function saveLocalContacts(contacts: ContactEntry[]): void {
  try {
    window.localStorage.setItem(CONTACTS_STORAGE_KEY, JSON.stringify(contacts));
  } catch {
    // Ignore storage errors cleanly
  }
}

const RELATION_SYNONYMS: Record<string, string[]> = {
  mom: ['mom', 'mummy', 'maa', 'ma', 'mother', 'amma', 'aai', 'mamma', 'मम्मी', 'माँ', 'मां', 'आई', 'अम्मा'],
  dad: ['dad', 'papa', 'father', 'baba', 'abba', 'pitaji', 'pappa', 'पापा', 'पिताजी', 'बाबा', 'अब्बा'],
  brother: ['brother', 'bhai', 'bhaiya', 'bro', 'dada', 'भाई', 'भैया', 'दादा'],
  sister: ['sister', 'didi', 'behen', 'sis', 'दीदी', 'बहन'],
  wife: ['wife', 'biwi', 'patni', 'पत्नी', 'बीवी'],
  husband: ['husband', 'pati', 'पति'],
  friend: ['friend', 'dost', 'buddy', 'दोस्त'],
};

function normalizeToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[.,!?'"`]/g, '')
    .replace(/\s+/g, ' ');
}

function expandRelationTokens(query: string): string[] {
  const norm = normalizeToken(query);
  const tokens = new Set<string>([norm]);
  for (const group of Object.values(RELATION_SYNONYMS)) {
    if (group.includes(norm)) {
      for (const synonym of group) tokens.add(synonym);
    }
  }
  return Array.from(tokens);
}

export function matchContacts(query: string, contacts: ContactEntry[]): {
  matchType: 'exact_single' | 'ambiguous' | 'none';
  matches: ContactEntry[];
} {
  const normQuery = normalizeToken(query);
  if (!normQuery) return { matchType: 'none', matches: [] };

  const expanded = expandRelationTokens(normQuery);
  const exactMatches: ContactEntry[] = [];
  const partialMatches: ContactEntry[] = [];
  const seenIds = new Set<string>();

  for (const contact of contacts) {
    const candidates = [
      contact.name,
      contact.relation ?? '',
      ...contact.aliases,
    ]
      .map(normalizeToken)
      .filter(Boolean);

    // Also include first name for matching queries like "Call Rahul"
    const firstWord = normalizeToken(contact.name.split(/\s+/)[0] ?? '');

    const isExact = candidates.some((c) => expanded.includes(c));
    if (isExact) {
      if (!seenIds.has(contact.id)) {
        seenIds.add(contact.id);
        exactMatches.push(contact);
      }
      continue;
    }

    const isFirstWordExact = firstWord && expanded.includes(firstWord);
    const isSubstring = candidates.some(
      (c) =>
        (normQuery.length >= 2 && c.includes(normQuery)) ||
        (c.length >= 2 && expanded.some((t) => t === c))
    );

    if (isFirstWordExact || isSubstring) {
      if (!seenIds.has(contact.id)) {
        seenIds.add(contact.id);
        partialMatches.push(contact);
      }
    }
  }

  if (exactMatches.length === 1) {
    return { matchType: 'exact_single', matches: exactMatches };
  }
  if (exactMatches.length > 1) {
    return { matchType: 'ambiguous', matches: exactMatches };
  }
  if (partialMatches.length === 1) {
    return { matchType: 'exact_single', matches: partialMatches };
  }
  if (partialMatches.length > 1) {
    return { matchType: 'ambiguous', matches: partialMatches };
  }
  return { matchType: 'none', matches: [] };
}
