// Access to Claude when the app runs as a claude.ai artifact (the viewer's own account, asked for consent).
// Elsewhere (npm run dev, a plain browser) there is no Claude here, and the app offers copy-and-paste instead.

export interface SampleOptions { onText?: (u: { text: string; delta: string }) => void; signal?: AbortSignal; modelTier?: 'quick' | 'default' | 'complex'; cache?: boolean }
export type SampleFn = (input: string, opts?: SampleOptions) => Promise<{ text: string; truncated: boolean }>;
export interface SampleError { code: string; message: string; text?: string }

type Host = { use: (name: string) => Promise<unknown> };

let pending: Promise<SampleFn | null> | null = null;

export function getSample(): Promise<SampleFn | null> {
  if (!pending) {
    const host = (window as unknown as { claude?: Host }).claude;
    pending = host?.use ? host.use('sample').then((f) => (typeof f === 'function' ? (f as SampleFn) : null)).catch(() => null) : Promise.resolve(null);
  }
  return pending;
}

export function sampleErrorText(e: unknown): string {
  const code = (e as SampleError)?.code;
  switch (code) {
    case 'not_granted': case 'sampling_disabled': case 'not_declared': case 'capability_disabled': case 'capability_removed':
      return 'Claude isn\'t available to this app right now. Use "Copy for Claude" and paste it into a chat instead.';
    case 'rate_limited': return 'You\'ve hit a usage limit. Try again in a little while, or copy the request into a chat.';
    case 'session_expired': return 'Your Claude sign-in expired. Sign in again and retry.';
    case 'prompt_too_large': return 'The campaign is too big to send in one go. Trim old notes, or use "Copy for Claude".';
    case 'refused': return 'Claude declined that request. Try rewording it.';
    case 'cancelled': return '';
    default: return 'Something went wrong reaching Claude. Try again.';
  }
}
