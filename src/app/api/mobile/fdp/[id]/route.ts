import { NextResponse } from "next/server";
import { idParam, notFound, requireModule } from "@/lib/mobile-api";
import { getFdp } from "@/lib/fdp-queries";
import { listAttachments } from "@/lib/attachment-queries";

/** One FDP record and its certificates/files. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireModule("fdp");
  if ("error" in a) return a.error;
  const id = idParam((await params).id);
  if (!id) return notFound("programme");

  const [fdp, files] = await Promise.all([getFdp(id), listAttachments("FDP", id)]);
  if (!fdp) return notFound("programme");
  return NextResponse.json({ success: true, message: "", fdp, files });
}
