export function isPrimaryPointer(event: PointerEvent) {
  return event.isPrimary && event.button === 0;
}

export function downloadBlob(blob: Blob, filename: string) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  try {
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    // Give the browser time to begin the download before releasing the Blob.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
