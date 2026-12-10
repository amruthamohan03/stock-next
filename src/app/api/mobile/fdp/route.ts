import { NextResponse } from "next/server";
import { requireModule } from "@/lib/mobile-api";
import { listFdps } from "@/lib/fdp-queries";

/** Faculty development programmes for the mobile list — the same query as the web page. */
export async function GET() {
  const a = await requireModule("fdp");
  if ("error" in a) return a.error;
  return NextResponse.json({ success: true, message: "", rows: await listFdps() });
}
