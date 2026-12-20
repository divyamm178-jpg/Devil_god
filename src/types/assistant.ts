export type BridgeEnvironment = 'android-webview' | 'capacitor' | 'browser';

export type AssistantConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'error';

export type AssistantVoiceState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'interrupted';

export type ActionStatus =
  | 'executed'
  | 'awaiting_confirmation'
  | 'ambiguous'
  | 'not_found'
  | 'not_installed'
  | 'unsupported'
  | 'blocked'
  | 'cancelled'
  | 'invalid';

export interface ContactEntry {
  id: string;
  name: string;
  phoneNumber: string;
  relation?: string;
  aliases: string[];
  source: 'native' | 'local';
}

export interface PendingCallAction {
  id: string;
  type: 'call';
  displayName: string;
  phoneNumber: string;
  relation?: string;
  source: 'native' | 'local' | 'direct_number';
  reason: string;
  toolCallId?: string;
  createdAt: number;
}

export interface AmbiguousContactAction {
  id: string;
  type: 'ambiguous_contact';
  query: string;
  matches: ContactEntry[];
  toolCallId?: string;
  createdAt: number;
}

export interface ActionExecutionRecord {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  status: ActionStatus;
  executed: boolean;
  platform: BridgeEnvironment;
  summary: string;
  details?: string;
  targetUrl?: string;
  contact?: ContactEntry;
  matches?: ContactEntry[];
  timestamp: number;
}

export interface TranscriptEntry {
  id: string;
  role: 'user' | 'assistant' | 'action';
  text: string;
  timestamp: number;
  languageHint?: string;
  isStreaming?: boolean;
  actionRecord?: ActionExecutionRecord;
}

export interface SafeAppDefinition {
  id: string;
  label: string;
  aliases: string[];
  androidPackage: string;
  androidScheme?: string;
  webFallbackUrl?: string;
  browserSupported: boolean;
  description: string;
  sampleCommands: string[];
}

export interface ToolResultPayload {
  executed: boolean;
  status: ActionStatus;
  platform: BridgeEnvironment;
  message: string;
  target?: string;
  contact?: ContactEntry;
  matches?: ContactEntry[];
  requiresConfirmation?: boolean;
  confirmationPrompt?: string;
}

export interface ServerToClientMessage {
  type:
    | 'ready'
    | 'audio'
    | 'input_transcript'
    | 'output_transcript'
    | 'interrupted'
    | 'turn_complete'
    | 'tool_call'
    | 'error'
    | 'closed';
  data?: string;
  text?: string;
  isFinal?: boolean;
  callId?: string;
  name?: string;
  args?: Record<string, unknown>;
  message?: string;
  model?: string;
  voice?: string;
}
