import { isAllowedChatLink } from '@/store';

/**
 * Hands the text over: the system share sheet, or the clipboard plus the saved chat link.
 * Never throws: `'manual'` means the user has to copy the text shown on screen,
 * `'cancelled'` that the user closed the share sheet.
 */
export async function shareText(
  text: string,
  mode: 'share' | 'chat',
  chatLink: string | null,
): Promise<'shared' | 'opened' | 'manual' | 'cancelled'> {
  try {
    if (mode === 'share') {
      await navigator.share({ text });
      return 'shared';
    }
    await navigator.clipboard.writeText(text);
    // Only Signal links are ever opened, whatever the stored value says.
    if (!chatLink || !isAllowedChatLink(chatLink)) return 'manual';
    window.open(chatLink, '_blank', 'noopener');
    return 'opened';
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    return 'manual';
  }
}
