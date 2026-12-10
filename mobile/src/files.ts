import { Platform } from "react-native";
import { Directory, File, Paths } from "expo-file-system";
import { getContentUriAsync } from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import * as Sharing from "expo-sharing";
import { getServerUrl, getToken } from "./api";

/**
 * Downloading and opening attachments (`/api/attachment?id=`).
 *
 * The route needs the bearer token, so nothing can simply open its URL: the
 * file is downloaded into the app's cache with the header first. On Android it
 * is then handed to whichever app views that type (a PDF reader, the gallery…)
 * through a content:// URI with read permission — the reliable way; if the
 * phone has no such app, the share sheet offers the rest. Download and open
 * fail separately, with the real reason, so a message says which step broke.
 */

type Result = { ok: boolean; message: string };

/** Full URL of an attachment, for <Image> (with `authHeaders()`) or downloading. */
export function attachmentUrl(id: number) {
  return `${getServerUrl()}/api/attachment?id=${id}`;
}

export function authHeaders(): Record<string, string> {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/** Download once into the cache; later opens reuse the copy. */
async function download(id: number, name: string): Promise<File> {
  const dir = new Directory(Paths.cache, "attachments");
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const safe = name.replace(/[^\w.\-]+/g, "_") || `file-${id}`;
  const target = new File(dir, `${id}-${safe}`);
  if (target.exists && target.size > 0) return target;

  // Check first, so a 401/404 says so instead of saving an error page as the file.
  const head = await fetch(attachmentUrl(id), { method: "HEAD", headers: authHeaders() }).catch(() => null);
  if (head && !head.ok) {
    throw new Error(
      head.status === 401
        ? "Your session has expired. Sign out and in again."
        : head.status === 403
          ? "You don't have access to this file."
          : head.status === 404
            ? "This file is no longer on the server."
            : `The server answered ${head.status}.`
    );
  }

  if (target.exists) target.delete();
  return File.downloadFileAsync(attachmentUrl(id), target, { headers: authHeaders(), idempotent: true });
}

/** Hand a downloaded file to the app that views its type. */
async function open(file: File, mime: string | null, name: string) {
  if (Platform.OS === "android") {
    try {
      const contentUri = await getContentUriAsync(file.uri);
      await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
        data: contentUri,
        type: mime || undefined,
        flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
      });
      return;
    } catch {
      // No viewer for this type — fall through to the share sheet.
    }
  } else if (await File.canPreview(file).catch(() => false)) {
    await File.preview(file);
    return;
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error("There is no app on this phone that can open it.");
  await Sharing.shareAsync(file.uri, { mimeType: mime || undefined, dialogTitle: name });
}

export async function openAttachment(id: number, name: string, mime: string | null = null): Promise<Result> {
  let file: File;
  try {
    file = await download(id, name);
  } catch (e) {
    const reason = (e as Error)?.message || "unknown error";
    return { ok: false, message: `Couldn't download "${name}": ${reason}` };
  }
  try {
    await open(file, mime, name);
    return { ok: true, message: "" };
  } catch (e) {
    return { ok: false, message: `Downloaded, but couldn't open it: ${(e as Error)?.message || "unknown error"}` };
  }
}

/** Save/send a copy through the share sheet (WhatsApp, Drive, Files…). */
export async function shareAttachment(id: number, name: string, mime: string | null = null): Promise<Result> {
  try {
    const file = await download(id, name);
    await Sharing.shareAsync(file.uri, { mimeType: mime || undefined, dialogTitle: name });
    return { ok: true, message: "" };
  } catch (e) {
    return { ok: false, message: `Couldn't share "${name}": ${(e as Error)?.message || "unknown error"}` };
  }
}

/** 108609 → "106 KB" */
export function fileSize(bytes: number | null) {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function isImage(type: string | null, name: string | null) {
  return /^image\//.test(type ?? "") || /\.(png|jpe?g|gif|webp)$/i.test(name ?? "");
}

/** An icon for a file, from its MIME type or extension. */
export function fileIcon(type: string | null, name: string | null) {
  const s = `${type ?? ""} ${name ?? ""}`.toLowerCase();
  if (isImage(type, name)) return "image" as const;
  if (/pdf/.test(s)) return "document" as const;
  if (/sheet|excel|\.xlsx?|csv/.test(s)) return "grid" as const;
  if (/word|\.docx?/.test(s)) return "document-text" as const;
  if (/zip|compressed/.test(s)) return "archive" as const;
  return "attach" as const;
}
