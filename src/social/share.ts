import { isAllowedChatLink } from '@/store';

export type ShareOutcome = 'shared' | 'opened' | 'openedNoCopy' | 'manual' | 'cancelled';

/**
 * Hands the text over: the system share sheet, or the clipboard plus the saved chat link.
 * Never throws. `'opened'`: copied and chat opened; `'openedNoCopy'`: chat opened but the copy
 * failed (`navigator.clipboard` only exists on https), so the user has to copy the text shown;
 * `'manual'`: nothing could be opened, copy the text shown; `'cancelled'`: the user closed the
 * share sheet.
 */
export async function shareText(
  text: string,
  mode: 'share' | 'chat',
  chatLink: string | null,
): Promise<ShareOutcome> {
  try {
    if (mode === 'share') {
      await navigator.share({ text });
      return 'shared';
    }
    let copied = true;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Missing on http, or denied: the chat is opened all the same.
      copied = false;
    }
    // Only Signal links are ever opened, whatever the stored value says.
    if (!chatLink || !isAllowedChatLink(chatLink)) return 'manual';
    window.open(chatLink, '_blank', 'noopener');
    return copied ? 'opened' : 'openedNoCopy';
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    return 'manual';
  }
}
