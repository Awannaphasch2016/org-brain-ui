import { REPLY_FILE_TYPES, REPLY_MAX_FILE_BYTES, REPLY_MAX_FILES, type ReplyFileProblem } from "@/domain/types";

/** The file's extension, lower case, with the dot ("" when it has none). */
export function fileExtension(name: string) {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(i).toLowerCase() : "";
}

/**
 * The file rule for replies (D4), checked before upload and again by the server:
 * `.md .txt .csv .json`, at most 1 MB each and 5 per reply, no two with the same name.
 */
export function replyFileProblem(file: { name: string; size: number }, attached: { name: string }[]): ReplyFileProblem | null {
  if (!(REPLY_FILE_TYPES as readonly string[]).includes(fileExtension(file.name))) return "file_type";
  if (file.size > REPLY_MAX_FILE_BYTES) return "file_size";
  if (attached.some((f) => f.name === file.name)) return "file_duplicate";
  if (attached.length >= REPLY_MAX_FILES) return "file_count";
  return null;
}

/** "512 B", "2.4 KB", "1.0 MB". */
export function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
