import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { loadStockEntry } from "@/app/(dashboard)/stock/entry";

/**
 * One stock entry, in the shape `PUT /api/stock` takes back, with its
 * serial-numbered units — the phone's edit screen. The web edit page reads
 * the same loader.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0)
    return NextResponse.json({ success: false, message: "A valid entry id is required" }, { status: 400 });

  const entry = await loadStockEntry(id);
  if (!entry) return NextResponse.json({ success: false, message: "That stock entry no longer exists" }, { status: 404 });
  return NextResponse.json({ success: true, message: "", entry });
}
