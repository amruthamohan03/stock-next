import { NextResponse } from "next/server";
import { idParam, notFound, requireModule } from "@/lib/mobile-api";
import { getStudyMaterial } from "@/lib/study-material-queries";
import { listAttachments } from "@/lib/attachment-queries";

/** One study material and its files (opened through /api/attachment?id=). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await requireModule("studyMaterial");
  if ("error" in a) return a.error;
  const id = idParam((await params).id);
  if (!id) return notFound("study material");

  const [material, files] = await Promise.all([getStudyMaterial(id), listAttachments("MATERIAL", id)]);
  if (!material) return notFound("study material");
  return NextResponse.json({ success: true, message: "", material, files });
}
