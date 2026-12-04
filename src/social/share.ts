import { isAllowedChatLink } from '@/store';

/**
 * `'shared'`: sent through the system share sheet; `'opened'`: copied and chat opened;
 * `'openedNoCopy'`: chat opened but the copy failed (`navigator.clipboard` only exists on https);
 * `'noShare'`: the phone has no share sheet here (`navigator.share` only exists on https) and no
 * chat link is saved; `'noLink'`: chat mode without a saved Signal link; `'manual'`: sharing
 * failed; `'cancelled'`: the user closed the share sheet.
 */
export type ShareOutcome =
  'shared' | 'opened' | 'openedNoCopy' | 'noShare' | 'noLink' | 'manual' | 'cancelled';

/** The first Signal chat link in what the user pasted (Signal copies it with a sentence around). */
export function findChatLink(pasted: string): string | null {
  for (const match of pasted.matchAll(/https:\/\/\S+/g)) {
    const candidate = match[0].replace(/[.,;:!?)»”"']+$/, '');
    if (isAllowedChatLink(candidate)) return candidate;
  }
  return null;
}

/** Copies the text; false when the clipboard is missing (http) or denied. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Hands the text over: the system share sheet, or the clipboard plus the saved chat link (also in
 * share mode when the phone has no share sheet, as on http). Never throws.
 */
export async function shareText(
  text: string,
  mode: 'share' | 'chat',
  chatLink: string | null,
): Promise<ShareOutcome> {
  try {
    if (mode === 'share' && typeof navigator.share === 'function') {
      await navigator.share({ text });
      return 'shared';
    }
    // Only Signal links are ever opened, whatever the stored value says.
    if (!chatLink || !isAllowedChatLink(chatLink)) return mode === 'share' ? 'noShare' : 'noLink';
    // The copy starts while the page still has the focus, and the chat opens at once, still inside
    // the tap: Safari blocks a window opened after waiting.
    const copy = copyText(text);
    window.open(chatLink, '_blank', 'noopener');
    return (await copy) ? 'opened' : 'openedNoCopy';
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    return 'manual';
  }
}
