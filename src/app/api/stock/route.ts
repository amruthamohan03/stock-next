import { NextResponse, type NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { getSession } from "@/lib/session";
import { recompute } from "@/lib/stock-ledger";
import { insertStockEntry, ledgerRowFor, parseStockEntry, type StockEntryBody } from "@/lib/stock-entry";
import { SerialClashError, dropSerials, saveSerials } from "@/lib/stock-serials";
import { getStockRows } from "@/app/(dashboard)/stock/list";
import { stockTransactionT } from "@/db/schema";

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  const parsed = parseStockEntry((await req.json()) as StockEntryBody);
  if ("error" in parsed) return NextResponse.json({ success: false, message: parsed.error }, { status: 400 });

  try {
    const id = await db.transaction((tx) => insertStockEntry(tx, parsed, session.id));
    return NextResponse.json({ success: true, message: "Stock transaction saved", id });
  } catch (e) {
    return NextResponse.json({ success: false, message: (e as Error).message }, { status: e instanceof SerialClashError ? 409 : 500 });
  }
}

export async function PUT(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  const body = (await req.json()) as StockEntryBody;
  const id = Number(body.id);
  if (!Number.isInteger(id) || id <= 0)
    return NextResponse.json({ success: false, message: "A valid transaction id is required" }, { status: 400 });

  const parsed = parseStockEntry(body);
  if ("error" in parsed) return NextResponse.json({ success: false, message: parsed.error }, { status: 400 });

  try {
    await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ stock_book_id: stockTransactionT.stock_book_id })
        .from(stockTransactionT)
        .where(and(eq(stockTransactionT.id, id), eq(stockTransactionT.display, "Y")))
        .limit(1);
      if (!existing) throw new Error("Transaction not found");

      const bookId = parsed.newItemId
        ? await ledgerRowFor(tx, parsed.newItemId, parsed.newLocationId, session.id)
        : parsed.bookId;

      await tx
        .update(stockTransactionT)
        .set({
          ...parsed.values,
          stock_book_id: bookId,
          updated_by: session.id,
          updated_at: new Date(),
        })
        .where(eq(stockTransactionT.id, id));

      // An array is the entry's full list of units; undefined leaves them alone.
      if (parsed.serials) await saveSerials(tx, id, bookId, parsed.serials, session.id);

      // Recompute the destination book and, if it moved, the source book too.
      await recompute(tx, bookId);
      if (existing.stock_book_id !== bookId) await recompute(tx, existing.stock_book_id);
    });
    return NextResponse.json({ success: true, message: "Stock transaction updated", id });
  } catch (e) {
    return NextResponse.json({ success: false, message: (e as Error).message }, { status: e instanceof SerialClashError ? 409 : 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });

  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0)
    return NextResponse.json({ success: false, message: "A valid transaction id is required" }, { status: 400 });

  try {
    await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ stock_book_id: stockTransactionT.stock_book_id })
        .from(stockTransactionT)
        .where(eq(stockTransactionT.id, id))
        .limit(1);
      if (!existing) throw new Error("Transaction not found");

      await tx.update(stockTransactionT).set({ display: "N", updated_by: session.id, updated_at: new Date() }).where(eq(stockTransactionT.id, id));
      await dropSerials(tx, id, session.id);
      await recompute(tx, existing.stock_book_id);
    });
    return NextResponse.json({ success: true, message: "Stock transaction deleted" });
  } catch (e) {
    return NextResponse.json({ success: false, message: (e as Error).message }, { status: e instanceof SerialClashError ? 409 : 500 });
  }
}

/**
 * The stock ledger as JSON — the mobile app's list screen.
 *
 * Searching and paging happen on the server here: the web page hands a block
 * of rows to `DataTable` and lets the browser do it, but a phone can't hold
 * the whole ledger.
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
  const pageSize = num("pageSize", 25, 100);

  const { rows, total } = await getStockRows({
    search: sp.get("search") ?? "",
    limit: pageSize,
    offset: (page - 1) * pageSize,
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
