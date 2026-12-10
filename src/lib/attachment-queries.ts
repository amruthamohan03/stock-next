import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { attachmentT } from "@/db/schema";
import type { OwnerType } from "@/lib/attachment";
import type { AttachmentRow } from "@/components/attachment-panel";

/**
 * The visible files attached to one record, oldest first, in the shape
 * `AttachmentPanel` and the mobile API both take. Server-only: it imports the
 * db client.
 */
export async function listAttachments(ownerType: OwnerType, ownerId: number): Promise<AttachmentRow[]> {
  const rows = await db
    .select({
      id: attachmentT.id,
      category: attachmentT.category,
      title: attachmentT.title,
      file_name: attachmentT.file_name,
      file_type: attachmentT.file_type,
      file_size: attachmentT.file_size,
      created_at: attachmentT.created_at,
    })
    .from(attachmentT)
    .where(
      and(
        eq(attachmentT.owner_type, ownerType),
        eq(attachmentT.owner_id, ownerId),
        eq(attachmentT.display, "Y")
      )
    )
    .orderBy(asc(attachmentT.id));

  return rows.map((f) => ({
    ...f,
    category: f.category ?? "OTHER",
    created_at: f.created_at ? String(f.created_at) : null,
  }));
}
