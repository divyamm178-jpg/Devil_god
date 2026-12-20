import type {
  BridgeEnvironment,
  ContactEntry,
  SafeAppDefinition,
  ToolResultPayload,
} from '../types/assistant.ts';
import {
  loadLocalContacts,
  matchContacts,
  sanitizePhoneNumber,
} from './contacts.ts';

/**
 * Typed interface expected from an Android APK WebView wrapper
 * (`webView.addJavascriptInterface(bridge, "DevilNativeBridge")`).
 */
export interface DevilAndroidBridge {
  isAppInstalled?: (packageName: string) => boolean;
  launchApp?: (packageName: string, scheme?: string) => boolean | string;
  openWhatsApp?: (phoneNumber: string, message: string) => boolean | string;
  makePhoneCall?: (phoneNumber: string) => boolean | string;
  lookupContacts?: (query: string) => string; // JSON array of { id, name, phoneNumber, relation?, aliases? }
  getDeviceInfo?: () => string;
}

interface CapacitorLike {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: {
    AppLauncher?: {
      canOpenUrl?: (opts: { url: string }) => Promise<{ value: boolean }>;
      openUrl?: (opts: { url: string }) => Promise<{ completed: boolean }>;
    };
    DevilBridge?: DevilAndroidBridge;
  };
}

declare global {
  interface Window {
    DevilNativeBridge?: DevilAndroidBridge;
    AndroidBridge?: DevilAndroidBridge;
    Capacitor?: CapacitorLike;
  }
}

export const SAFE_APPS: SafeAppDefinition[] = [
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    aliases: ['whatsapp', 'whats app', 'wa', 'व्हाट्सएप', 'वॉट्सऐप', 'व्हाट्सऐप'],
    androidPackage: 'com.whatsapp',
    androidScheme: 'whatsapp://send',
    webFallbackUrl: 'https://web.whatsapp.com/',
    browserSupported: true,
    description: 'Opens WhatsApp app on Android or WhatsApp Web / deep link in browser.',
    sampleCommands: ['Open WhatsApp', 'WhatsApp kholo', 'WhatsApp open karo', 'WhatsApp chalao'],
  },
  {
    id: 'youtube',
    label: 'YouTube',
    aliases: ['youtube', 'you tube', 'yt', 'यूट्यूब'],
    androidPackage: 'com.google.android.youtube',
    androidScheme: 'vnd.youtube://',
    webFallbackUrl: 'https://www.youtube.com/',
    browserSupported: true,
    description: 'Opens YouTube app via native intent or YouTube in a new browser tab.',
    sampleCommands: ['Open YouTube', 'YouTube kholo', 'YouTube chalao'],
  },
  {
    id: 'instagram',
    label: 'Instagram',
    aliases: ['instagram', 'insta', 'ig', 'इंस्टाग्राम', 'इंस्टा'],
    androidPackage: 'com.instagram.android',
    androidScheme: 'instagram://app',
    webFallbackUrl: 'https://www.instagram.com/',
    browserSupported: true,
    description: 'Opens Instagram app on Android or instagram.com in browser.',
    sampleCommands: ['Open Instagram', 'Insta kholo', 'Instagram chalao'],
  },
  {
    id: 'chrome',
    label: 'Chrome',
    aliases: ['chrome', 'google chrome', 'browser', 'क्रोम'],
    androidPackage: 'com.android.chrome',
    androidScheme: 'googlechrome://',
    webFallbackUrl: undefined,
    browserSupported: false,
    description: 'Requires Android native bridge to launch Chrome app directly from a web page.',
    sampleCommands: ['Open Chrome', 'Chrome kholo'],
  },
  {
    id: 'maps',
    label: 'Google Maps',
    aliases: ['maps', 'google maps', 'map', 'मैप्स', 'गूगल मैप्स'],
    androidPackage: 'com.google.android.apps.maps',
    androidScheme: 'geo:0,0',
    webFallbackUrl: 'https://maps.google.com/',
    browserSupported: true,
    description: 'Opens Google Maps app on Android or Google Maps in browser.',
    sampleCommands: ['Open Maps', 'Google Maps kholo'],
  },
  {
    id: 'gmail',
    label: 'Gmail',
    aliases: ['gmail', 'email', 'mail', 'जीमेल', 'ईमेल'],
    androidPackage: 'com.google.android.gm',
    androidScheme: 'googlegmail://',
    webFallbackUrl: 'https://mail.google.com/',
    browserSupported: true,
    description: 'Opens Gmail app on Android or Gmail web inbox in browser.',
    sampleCommands: ['Open Gmail', 'Email kholo'],
  },
  {
    id: 'spotify',
    label: 'Spotify',
    aliases: ['spotify', 'स्पॉटिफाई'],
    androidPackage: 'com.spotify.music',
    androidScheme: 'spotify://',
    webFallbackUrl: 'https://open.spotify.com/',
    browserSupported: true,
    description: 'Opens Spotify app on Android or Spotify Web Player in browser.',
    sampleCommands: ['Open Spotify', 'Spotify chalao'],
  },
  {
    id: 'settings',
    label: 'Device Settings',
    aliases: ['settings', 'phone settings', 'device settings', 'सेटिंग्स'],
    androidPackage: 'com.android.settings',
    androidScheme: undefined,
    webFallbackUrl: undefined,
    browserSupported: false,
    description: 'Android system settings can only be opened inside the native APK wrapper.',
    sampleCommands: ['Open Settings', 'Settings kholo'],
  },
  {
    id: 'phone',
    label: 'Phone Dialer',
    aliases: ['phone', 'dialer', 'call app', 'फ़ोन', 'फोन', 'डायलर'],
    androidPackage: 'com.android.dialer',
    androidScheme: 'tel:',
    webFallbackUrl: undefined,
    browserSupported: false,
    description: 'Opening the system dialer directly works best on mobile devices or inside the Android APK.',
    sampleCommands: ['Open Phone', 'Dialer kholo'],
  },
];

export function detectBridgeEnvironment(): BridgeEnvironment {
  if (typeof window === 'undefined') return 'browser';
  if (window.DevilNativeBridge || window.AndroidBridge) {
    return 'android-webview';
  }
  if (window.Capacitor?.isNativePlatform?.()) {
    return 'capacitor';
  }
  return 'browser';
}

function getNativeBridge(): DevilAndroidBridge | null {
  if (typeof window === 'undefined') return null;
  if (window.DevilNativeBridge) return window.DevilNativeBridge;
  if (window.AndroidBridge) return window.AndroidBridge;
  if (window.Capacitor?.Plugins?.DevilBridge) return window.Capacitor.Plugins.DevilBridge;
  return null;
}

export function resolveSafeApp(rawName: string): SafeAppDefinition | null {
  const normalized = rawName.trim().toLowerCase().replace(/[.,!?'"`]/g, '').replace(/\s+/g, ' ');
  if (!normalized) return null;
  for (const app of SAFE_APPS) {
    if (app.id === normalized || app.label.toLowerCase() === normalized) return app;
    if (app.aliases.some((alias) => normalized === alias || normalized.includes(alias))) {
      return app;
    }
  }
  return null;
}

function parseBridgeResult(result: boolean | string | undefined): {
  ok: boolean;
  reason?: string;
} {
  if (result === true) return { ok: true };
  if (result === false || result === undefined) return { ok: false, reason: 'native_declined' };
  const lower = result.trim().toLowerCase();
  if (lower === 'ok' || lower === 'success' || lower === 'launched' || lower === 'true') {
    return { ok: true };
  }
  return { ok: false, reason: result };
}

function attemptSafeExternalOpen(url: string): { opened: boolean; reason?: string } {
  try {
    const parsed = new URL(url);
    if (!['https:', 'http:', 'tel:', 'whatsapp:'].includes(parsed.protocol)) {
      return { opened: false, reason: 'Blocked disallowed URL scheme.' };
    }
    const anchor = document.createElement('a');
    anchor.href = url;
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
    }
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    return { opened: true };
  } catch (err) {
    return {
      opened: false,
      reason: err instanceof Error ? err.message : 'Browser prevented launching the link.',
    };
  }
}

export async function executeOpenApp(rawAppName: string): Promise<ToolResultPayload> {
  const platform = detectBridgeEnvironment();
  const app = resolveSafeApp(rawAppName);

  if (!app) {
    return {
      executed: false,
      status: 'unsupported',
      platform,
      message: `I don't have a safe launcher configured for "${rawAppName}". Supported apps are YouTube, Instagram, WhatsApp, Chrome, Maps, Gmail, Spotify, Settings, and Phone.`,
    };
  }

  const nativeBridge = getNativeBridge();

  if (nativeBridge && platform === 'android-webview') {
    try {
      if (typeof nativeBridge.isAppInstalled === 'function') {
        const installed = nativeBridge.isAppInstalled(app.androidPackage);
        if (!installed) {
          return {
            executed: false,
            status: 'not_installed',
            platform,
            target: app.label,
            message: `${app.label} is not installed on this Android device.`,
          };
        }
      }
      if (typeof nativeBridge.launchApp === 'function') {
        const res = parseBridgeResult(nativeBridge.launchApp(app.androidPackage, app.androidScheme));
        if (res.ok) {
          return {
            executed: true,
            status: 'executed',
            platform,
            target: app.label,
            message: `${app.label} was launched on this Android device.`,
          };
        }
        return {
          executed: false,
          status: res.reason?.includes('install') ? 'not_installed' : 'blocked',
          platform,
          target: app.label,
          message: `Android could not open ${app.label}${res.reason ? ` (${res.reason})` : ''}.`,
        };
      }
    } catch (err) {
      return {
        executed: false,
        status: 'blocked',
        platform,
        target: app.label,
        message: `Native Android bridge failed to open ${app.label}: ${err instanceof Error ? err.message : 'unknown error'}.`,
      };
    }
  }

  if (platform === 'capacitor' && window.Capacitor?.Plugins?.AppLauncher?.openUrl) {
    const scheme = app.androidScheme || app.androidPackage;
    try {
      const can = window.Capacitor.Plugins.AppLauncher.canOpenUrl
        ? await window.Capacitor.Plugins.AppLauncher.canOpenUrl({ url: scheme })
        : { value: true };
      if (!can.value) {
        return {
          executed: false,
          status: 'not_installed',
          platform,
          target: app.label,
          message: `${app.label} is not installed on this device.`,
        };
      }
      const opened = await window.Capacitor.Plugins.AppLauncher.openUrl({ url: scheme });
      return {
        executed: Boolean(opened.completed),
        status: opened.completed ? 'executed' : 'blocked',
        platform,
        target: app.label,
        message: opened.completed
          ? `${app.label} was opened via Capacitor.`
          : `The device could not open ${app.label}.`,
      };
    } catch (err) {
      return {
        executed: false,
        status: 'blocked',
        platform,
        target: app.label,
        message: `Capacitor could not open ${app.label}: ${err instanceof Error ? err.message : 'unknown error'}.`,
      };
    }
  }

  // Standard browser fallback — stay completely honest about limits
  if (!app.browserSupported || !app.webFallbackUrl) {
    return {
      executed: false,
      status: 'unsupported',
      platform,
      target: app.label,
      message: `A standard web browser cannot launch ${app.label} directly on the device. Please use the Android APK build with the native bridge enabled.`,
    };
  }

  const openRes = attemptSafeExternalOpen(app.webFallbackUrl);
  if (!openRes.opened) {
    return {
      executed: false,
      status: 'blocked',
      platform,
      target: app.webFallbackUrl,
      message: `Browser blocked opening ${app.label}. You can open it directly from the action card link.`,
    };
  }

  return {
    executed: true,
    status: 'executed',
    platform,
    target: app.webFallbackUrl,
    message: `Triggered ${app.label} web link in a new browser tab. Note: browsers may block automatic popups outside a direct tap, so I also placed an Open link in the action card.`,
  };
}

export async function executeOpenWhatsApp(
  phoneNumber?: string,
  message?: string
): Promise<ToolResultPayload> {
  const platform = detectBridgeEnvironment();
  const cleanPhone = phoneNumber ? sanitizePhoneNumber(phoneNumber) : null;
  const digitsOnly = cleanPhone ? cleanPhone.replace(/\D/g, '') : '';
  const safeText = (message ?? '').trim().slice(0, 500);

  if (phoneNumber && !cleanPhone) {
    return {
      executed: false,
      status: 'invalid',
      platform,
      message: `"${phoneNumber}" doesn't look like a valid phone number.`,
    };
  }

  const nativeBridge = getNativeBridge();
  if (nativeBridge && platform === 'android-webview') {
    if (typeof nativeBridge.isAppInstalled === 'function' && !nativeBridge.isAppInstalled('com.whatsapp')) {
      return {
        executed: false,
        status: 'not_installed',
        platform,
        target: 'WhatsApp',
        message: 'WhatsApp is not installed on this Android device.',
      };
    }
    if (typeof nativeBridge.openWhatsApp === 'function') {
      try {
        const res = parseBridgeResult(nativeBridge.openWhatsApp(digitsOnly, safeText));
        return {
          executed: res.ok,
          status: res.ok ? 'executed' : res.reason?.includes('install') ? 'not_installed' : 'blocked',
          platform,
          target: cleanPhone ? `WhatsApp (${cleanPhone})` : 'WhatsApp',
          message: res.ok
            ? cleanPhone
              ? `WhatsApp opened for ${cleanPhone}.`
              : 'WhatsApp opened on this device.'
            : `WhatsApp could not be opened on this device${res.reason ? ` (${res.reason})` : ''}.`,
        };
      } catch (err) {
        return {
          executed: false,
          status: 'blocked',
          platform,
          message: `Native WhatsApp launch failed: ${err instanceof Error ? err.message : 'unknown error'}.`,
        };
      }
    }
  }

  // Fallback web / deep link
  const waUrl = digitsOnly
    ? `https://wa.me/${digitsOnly}${safeText ? `?text=${encodeURIComponent(safeText)}` : ''}`
    : safeText
      ? `https://wa.me/?text=${encodeURIComponent(safeText)}`
      : 'https://web.whatsapp.com/';

  const openRes = attemptSafeExternalOpen(waUrl);
  if (!openRes.opened) {
    return {
      executed: false,
      status: 'blocked',
      platform,
      target: waUrl,
      message: 'Browser blocked opening WhatsApp automatically. Please tap the WhatsApp link shown on screen.',
    };
  }

  return {
    executed: true,
    status: 'executed',
    platform,
    target: waUrl,
    message: digitsOnly
      ? `Triggered WhatsApp link for ${cleanPhone}. If your browser blocked the popup, use the Open link in the action card.`
      : 'Triggered WhatsApp Web link. If your browser blocked the popup, use the Open link in the action card.',
  };
}

export function lookupContactsAcrossSources(query: string): {
  platform: BridgeEnvironment;
  source: 'native' | 'local';
  matchType: 'exact_single' | 'ambiguous' | 'none';
  matches: ContactEntry[];
} {
  const platform = detectBridgeEnvironment();
  const nativeBridge = getNativeBridge();

  if (nativeBridge && typeof nativeBridge.lookupContacts === 'function') {
    try {
      const rawJson = nativeBridge.lookupContacts(query);
      const parsed = JSON.parse(rawJson);
      if (Array.isArray(parsed)) {
        const nativeContacts: ContactEntry[] = parsed
          .filter(
            (item) =>
              item &&
              typeof item.name === 'string' &&
              typeof item.phoneNumber === 'string'
          )
          .map((item, idx) => ({
            id: typeof item.id === 'string' ? item.id : `native-${idx}`,
            name: item.name,
            phoneNumber: item.phoneNumber,
            relation: typeof item.relation === 'string' ? item.relation : undefined,
            aliases: Array.isArray(item.aliases) ? item.aliases.filter((a: unknown) => typeof a === 'string') : [],
            source: 'native' as const,
          }));
        const matched = matchContacts(query, nativeContacts);
        return { platform, source: 'native', ...matched };
      }
    } catch {
      // Fall back to local saved contacts if native JSON failed
    }
  }

  const localContacts = loadLocalContacts();
  const matched = matchContacts(query, localContacts);
  return { platform, source: 'local', ...matched };
}

export function executePhoneCall(
  phoneNumber: string,
  displayName?: string
): ToolResultPayload {
  const platform = detectBridgeEnvironment();
  const cleanNumber = sanitizePhoneNumber(phoneNumber);

  if (!cleanNumber) {
    return {
      executed: false,
      status: 'invalid',
      platform,
      message: `"${phoneNumber}" is not a valid phone number, so I did not place a call.`,
    };
  }

  const nativeBridge = getNativeBridge();
  if (nativeBridge && typeof nativeBridge.makePhoneCall === 'function') {
    try {
      const res = parseBridgeResult(nativeBridge.makePhoneCall(cleanNumber));
      return {
        executed: res.ok,
        status: res.ok ? 'executed' : 'blocked',
        platform,
        target: cleanNumber,
        message: res.ok
          ? `Native call initiated to ${displayName ? `${displayName} (${cleanNumber})` : cleanNumber}.`
          : `Android denied or could not start the call to ${cleanNumber}${res.reason ? ` (${res.reason})` : ''}.`,
      };
    } catch (err) {
      return {
        executed: false,
        status: 'blocked',
        platform,
        target: cleanNumber,
        message: `Native calling failed: ${err instanceof Error ? err.message : 'unknown error'}.`,
      };
    }
  }

  const telUrl = `tel:${cleanNumber}`;
  const openRes = attemptSafeExternalOpen(telUrl);
  if (!openRes.opened) {
    return {
      executed: false,
      status: 'blocked',
      platform,
      target: telUrl,
      message: `Browser blocked opening the dialer for ${cleanNumber}. Please tap the Dial button on screen.`,
    };
  }

  return {
    executed: true,
    status: 'executed',
    platform,
    target: telUrl,
    message: `Handed off ${displayName ? `${displayName} (${cleanNumber})` : cleanNumber} to your device's dialer (tel: link). A normal web browser cannot confirm whether the call connected.`,
  };
}
