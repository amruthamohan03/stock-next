import { NextResponse } from "next/server";
import { requireModule } from "@/lib/mobile-api";
import { listStudyMaterials } from "@/lib/study-material-queries";

/** Study materials for the mobile list — the same query as the web page. */
export async function GET() {
  const a = await requireModule("studyMaterial");
  if ("error" in a) return a.error;
  return NextResponse.json({ success: true, message: "", rows: await listStudyMaterials() });
}
