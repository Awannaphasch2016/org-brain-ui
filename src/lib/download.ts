export function saveBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Reads a browser File into the upload shape used by the inputs service. */
export async function readUpload(file: File): Promise<{ name: string; mimeType: string; size: number; text: string | null }> {
  const textLike =
    /^text\/|json|xml|csv|markdown/.test(file.type) || /\.(md|txt|csv|json|ya?ml|xml|html?)$/i.test(file.name);
  const text = textLike && file.size < 400_000 ? await file.text() : null;
  return { name: file.name, mimeType: file.type || "application/octet-stream", size: file.size, text };
}
