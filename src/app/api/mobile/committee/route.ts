import { NextResponse } from "next/server";
import { requireModule } from "@/lib/mobile-api";
import { listCommittees } from "@/lib/committee-queries";

/** Committees for the mobile list — the same query as the web page. */
export async function GET() {
  const a = await requireModule("committee");
  if ("error" in a) return a.error;
  return NextResponse.json({ success: true, message: "", rows: await listCommittees() });
}
