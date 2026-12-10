import { NextResponse } from "next/server";
import { idParam, notFound, requireModule } from "@/lib/mobile-api";
import { getCommittee } from "@/lib/committee-queries";
import { listAttachments } from "@/lib/attachment-queries";

/** One committee: details, members in order, events and files. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireModule("committee");
  if ("error" in a) return a.error;
  const id = idParam((await params).id);
  if (!id) return notFound("committee");

  const [{ committee, members, events }, files] = await Promise.all([
    getCommittee(id),
    listAttachments("COMMITTEE", id),
  ]);
  if (!committee) return notFound("committee");
  return NextResponse.json({ success: true, message: "", committee, members, events, files });
}
