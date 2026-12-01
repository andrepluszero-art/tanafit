/** Offers a file for download through a temporary link. Nothing leaves the device. */
export function downloadFile(file: Blob, filename: string): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser a moment to start the download before the URL goes away.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Offers a text file for download. */
export function downloadText(filename: string, text: string, type = 'application/json'): void {
  downloadFile(new Blob([text], { type }), filename);
}
