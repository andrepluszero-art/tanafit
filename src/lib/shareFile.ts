import { downloadFile } from './download';

/**
 * Shares a file with the system share sheet, or downloads it when that is
 * not possible. Never throws: `'cancelled'` means the user closed the sheet.
 */
export async function shareFile(file: File): Promise<'shared' | 'downloaded' | 'cancelled'> {
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] });
      return 'shared';
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
  }
  try {
    downloadFile(file, file.name);
    return 'downloaded';
  } catch {
    return 'cancelled';
  }
}
