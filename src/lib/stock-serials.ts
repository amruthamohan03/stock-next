import { and, asc, desc, eq, ilike, inArray, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import type { Tx } from "@/lib/stock-ledger";
import {
  issuedToMasterT,
  itemMasterT,
  stockBookT,
  stockSerialTrackingT,
  stockTransactionT,
} from "@/db/schema";
import { MAX_SERIALS } from "@/lib/serial-range";

/**
 * Serial numbers of the individual units a receipt brought in.
 *
 * A receipt of N units can carry N serials, one row each in
 * stock_serial_tracking_t, and every unit has its own location: it starts
 * where its stock book is and can be moved on its own afterwards. Shared by
 * `/api/stock` (the entry form, web and phone) and `/api/stock/serials` (the
 * per-unit list and edit).
 */

/** A serial already on another unit of the item — answered as 409, not 500. */
export class SerialClashError extends Error {}

/** One unit as a client sends it. A missing location means "the stock book's". */
export type SerialInput = { id?: number; serial_no: string; location_id: number | null };

/**
 * Validate the `serials` field of an entry.
 * `undefined` → the caller didn't send any (older phone builds, the Google
 * Sheet worker): leave whatever is stored alone. An array — even empty — is
 * the complete list for the entry, so on an edit, units left out are removed.
 */
export function parseSerials(raw: unknown, receiptQty: number): { serials: SerialInput[] | null } | { error: string } {
  if (raw === undefined || raw === null) return { serials: null };
  if (!Array.isArray(raw)) return { error: "Serial numbers must be a list" };
  if (raw.length === 0) return { serials: [] };
  if (raw.length > MAX_SERIALS) return { error: `At most ${MAX_SERIALS} serial numbers per entry` };
  if (receiptQty <= 0) return { error: "Serial numbers can only be recorded on stock coming in" };
  if (raw.length !== receiptQty)
    return {
      error: `Quantity is ${receiptQty} but ${raw.length} serial number${raw.length === 1 ? " was" : "s were"} given — enter one per unit`,
    };

  const seen = new Set<string>();
  const serials: SerialInput[] = [];
  for (const [i, r] of raw.entries()) {
    const o = (r ?? {}) as Record<string, unknown>;
    const serial = String(o.serial_no ?? "").trim();
    if (!serial) return { error: `Serial number ${i + 1} is empty` };
    if (serial.length > 100) return { error: `Serial number ${i + 1} is longer than 100 characters` };
    const key = serial.toUpperCase();
    if (seen.has(key)) return { error: `Serial number ${serial} is entered twice` };
    seen.add(key);
    const loc = Number(o.location_id);
    const id = Number(o.id);
    serials.push({
      id: Number.isInteger(id) && id > 0 ? id : undefined,
      serial_no: serial,
      location_id: Number.isInteger(loc) && loc > 0 ? loc : null,
    });
  }
  return { serials };
}

/** "PC-001 … PC-010" for the transaction's own one-line serial_no column. */
export function serialSummary(serials: SerialInput[]) {
  if (!serials.length) return null;
  const s =
    serials.length === 1
      ? serials[0].serial_no
      : `${serials[0].serial_no} … ${serials[serials.length - 1].serial_no} (${serials.length})`;
  return s.slice(0, 100);
}

/** Serials already used by another active unit of the same item. */
async function clashes(tx: Tx, itemId: number, serials: string[], exceptTxn?: number, exceptId?: number) {
  if (!serials.length) return [];
  const where: SQL[] = [
    eq(stockSerialTrackingT.display, "Y"),
    eq(stockBookT.item_id, itemId),
    inArray(sql`upper(${stockSerialTrackingT.serial_no})`, serials.map((s) => s.toUpperCase())),
  ];
  if (exceptTxn) where.push(ne(stockSerialTrackingT.stock_transaction_id, exceptTxn));
  if (exceptId) where.push(ne(stockSerialTrackingT.id, exceptId));
  const rows = await tx
    .select({ serial_no: stockSerialTrackingT.serial_no })
    .from(stockSerialTrackingT)
    .innerJoin(stockBookT, eq(stockBookT.id, stockSerialTrackingT.stock_book_id))
    .where(and(...where))
    .limit(5);
  return rows.map((r) => r.serial_no);
}

/**
 * Make the entry's units match `serials`: rows with an id are updated, new ones
 * inserted, and stored units missing from the list soft-deleted. Throws with a
 * user-facing message when a serial is already on another unit of the item.
 */
export async function saveSerials(tx: Tx, txnId: number, bookId: number, serials: SerialInput[], userId: number) {
  const [book] = await tx
    .select({ item_id: stockBookT.item_id, location_id: stockBookT.location_id })
    .from(stockBookT)
    .where(eq(stockBookT.id, bookId))
    .limit(1);
  if (!book) throw new Error("Stock book not found");

  const taken = await clashes(tx, book.item_id, serials.map((s) => s.serial_no), txnId);
  if (taken.length) throw new SerialClashError(`Serial number already recorded for this item: ${taken.join(", ")}`);

  const existing = await tx
    .select({ id: stockSerialTrackingT.id })
    .from(stockSerialTrackingT)
    .where(and(eq(stockSerialTrackingT.stock_transaction_id, txnId), eq(stockSerialTrackingT.display, "Y")));
  const keep = new Set(existing.map((e) => e.id));
  const kept = new Set<number>();
  const now = new Date();

  const fresh = [];
  for (const s of serials) {
    const location = s.location_id ?? book.location_id;
    if (s.id && keep.has(s.id)) {
      kept.add(s.id);
      await tx
        .update(stockSerialTrackingT)
        .set({ serial_no: s.serial_no, issued_to_location_id: location, stock_book_id: bookId, updated_by: userId, updated_at: now })
        .where(eq(stockSerialTrackingT.id, s.id));
    } else {
      fresh.push({
        stock_transaction_id: txnId,
        stock_book_id: bookId,
        serial_no: s.serial_no,
        issued_to_location_id: location,
        created_by: userId,
      });
    }
  }
  if (fresh.length) await tx.insert(stockSerialTrackingT).values(fresh);

  const dropped = [...keep].filter((id) => !kept.has(id));
  if (dropped.length)
    await tx
      .update(stockSerialTrackingT)
      .set({ display: "N", updated_by: userId, updated_at: now })
      .where(inArray(stockSerialTrackingT.id, dropped));
}

/** Soft-delete every unit of an entry (the entry itself was deleted). */
export async function dropSerials(tx: Tx, txnId: number, userId: number) {
  await tx
    .update(stockSerialTrackingT)
    .set({ display: "N", updated_by: userId, updated_at: new Date() })
    .where(and(eq(stockSerialTrackingT.stock_transaction_id, txnId), eq(stockSerialTrackingT.display, "Y")));
}

export type SerialRow = {
  id: number;
  serial_no: string;
  stock_transaction_id: number;
  transaction_date: string;
  item_name: string | null;
  location_id: number | null;
  location: string | null;
  book_location: string | null;
  item_status: string | null;
  /** The entry's description of the article (make, spec, …). */
  description: string | null;
};

/**
 * Units, newest receipt first. `search` matches serial, item and location;
 * `transactionId` narrows to one entry (its detail page, its edit form).
 */
export async function listSerials({
  search = "",
  limit = 500,
  offset = 0,
  transactionId,
}: { search?: string; limit?: number; offset?: number; transactionId?: number } = {}): Promise<{
  rows: SerialRow[];
  total: number;
}> {
  const where: SQL[] = [eq(stockSerialTrackingT.display, "Y"), eq(stockTransactionT.display, "Y")];
  if (transactionId) where.push(eq(stockSerialTrackingT.stock_transaction_id, transactionId));
  const term = search.trim();
  if (term) {
    const like = `%${term}%`;
    where.push(
      or(
        ilike(stockSerialTrackingT.serial_no, like),
        ilike(itemMasterT.item_name, like),
        ilike(issuedToMasterT.location_name, like),
        ilike(stockTransactionT.description, like)
      )!
    );
  }

  const rows = await db
    .select({
      id: stockSerialTrackingT.id,
      serial_no: stockSerialTrackingT.serial_no,
      stock_transaction_id: stockSerialTrackingT.stock_transaction_id,
      transaction_date: stockTransactionT.transaction_date,
      item_name: itemMasterT.item_name,
      location_id: stockSerialTrackingT.issued_to_location_id,
      location: issuedToMasterT.location_name,
      book_location: stockBookT.location,
      item_status: stockTransactionT.item_status,
      description: stockTransactionT.description,
      total: sql<number>`count(*) over ()`.mapWith(Number),
    })
    .from(stockSerialTrackingT)
    .innerJoin(stockTransactionT, eq(stockTransactionT.id, stockSerialTrackingT.stock_transaction_id))
    .leftJoin(stockBookT, eq(stockBookT.id, stockSerialTrackingT.stock_book_id))
    .leftJoin(itemMasterT, eq(itemMasterT.id, stockBookT.item_id))
    .leftJoin(issuedToMasterT, eq(issuedToMasterT.id, stockSerialTrackingT.issued_to_location_id))
    .where(and(...where))
    .orderBy(
      ...(transactionId
        ? [asc(stockSerialTrackingT.id)]
        : [desc(stockTransactionT.transaction_date), desc(stockSerialTrackingT.stock_transaction_id), asc(stockSerialTrackingT.id)])
    )
    .limit(limit)
    .offset(offset);

  return {
    total: rows[0]?.total ?? 0,
    rows: rows.map(({ total: _total, ...r }) => r),
  };
}

/** Change one unit's serial number and/or location. */
export async function updateSerial(id: number, serialNo: string, locationId: number, userId: number) {
  return db.transaction(async (tx) => {
    const [unit] = await tx
      .select({ id: stockSerialTrackingT.id, item_id: stockBookT.item_id })
      .from(stockSerialTrackingT)
      .innerJoin(stockBookT, eq(stockBookT.id, stockSerialTrackingT.stock_book_id))
      .where(and(eq(stockSerialTrackingT.id, id), eq(stockSerialTrackingT.display, "Y")))
      .limit(1);
    if (!unit) return { status: 404, message: "That unit no longer exists" };

    const [location] = await tx
      .select({ id: issuedToMasterT.id })
      .from(issuedToMasterT)
      .where(eq(issuedToMasterT.id, locationId))
      .limit(1);
    if (!location) return { status: 400, message: "Choose a location from the Location master" };

    const taken = await clashes(tx, unit.item_id, [serialNo], undefined, id);
    if (taken.length) return { status: 409, message: `Serial number ${serialNo} is already on another unit of this item` };

    await tx
      .update(stockSerialTrackingT)
      .set({ serial_no: serialNo, issued_to_location_id: locationId, updated_by: userId, updated_at: new Date() })
      .where(eq(stockSerialTrackingT.id, id));
    return { status: 200, message: "Unit updated" };
  });
}
