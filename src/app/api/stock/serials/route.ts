import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { listSerials, updateSerial } from "@/lib/stock-serials";

/**
 * Serial-numbered units (stock_serial_tracking_t).
 *
 * GET   ?search=&page=&pageSize=&transaction_id=  → paged list (the phone's
 *       Serial numbers screen; one entry's units with transaction_id)
 * PATCH { id, serial_no, location_id }            → change one unit
 */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  const sp = req.nextUrl.searchParams;
  const num = (key: string, fallback: number, max: number) => {
    const n = Number(sp.get(key));
    return Number.isFinite(n) && n >= 1 ? Math.min(Math.floor(n), max) : fallback;
  };
  const page = num("page", 1, 10_000);
  const pageSize = num("pageSize", 25, 500);
  const transactionId = num("transaction_id", 0, Number.MAX_SAFE_INTEGER) || undefined;

  const { rows, total } = await listSerials({
    search: sp.get("search") ?? "",
    limit: pageSize,
    offset: (page - 1) * pageSize,
    transactionId,
  });
  return NextResponse.json({
    success: true,
    message: "",
    page,
    pageSize,
    total,
    hasMore: page * pageSize < total,
    rows,
  });
}

export async function PATCH(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, message: "The request was not valid JSON" }, { status: 400 });
  }
  const id = Number(body.id);
  const serial = String(body.serial_no ?? "").trim();
  const locationId = Number(body.location_id);
  if (!Number.isInteger(id) || id <= 0)
    return NextResponse.json({ success: false, message: "A valid unit id is required" }, { status: 400 });
  if (!serial) return NextResponse.json({ success: false, message: "Enter a serial number" }, { status: 400 });
  if (serial.length > 100)
    return NextResponse.json({ success: false, message: "Serial number is longer than 100 characters" }, { status: 400 });
  if (!Number.isInteger(locationId) || locationId <= 0)
    return NextResponse.json({ success: false, message: "Choose a location" }, { status: 400 });

  try {
    const { status, message } = await updateSerial(id, serial, locationId, session.id);
    return NextResponse.json({ success: status === 200, message }, { status });
  } catch (e) {
    return NextResponse.json({ success: false, message: (e as Error).message }, { status: 500 });
  }
}
