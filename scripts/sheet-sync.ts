/**
 * Google Sheet ⇄ PostgreSQL sync worker.
 *
 *   npm run sheet:sync    one pass, then exit
 *   npm run sheet:watch   keep syncing every SHEET_SYNC_INTERVAL seconds (default 60)
 *
 * Each pass:
 *   1. pull   — PENDING rows from the Sheet's Inbox (sent by the phone, or typed
 *               into the Sheet by hand)
 *   2. apply  — each row through the same validation and ledger code as the
 *               website (`src/lib/stock-entry.ts`), one DB transaction per row
 *   3. ack    — mark every row APPLIED (with the transaction id) or ERROR (why)
 *   4. publish — rewrite the Items / Stock / Departments / … tabs from
 *               PostgreSQL so the phone's dropdowns and stock levels are fresh
 *
 * The worker only makes outgoing HTTPS calls to Google, so the PC needs no
 * public address. While the PC is off, entries simply wait in the Sheet.
 *
 * Needs SHEET_RELAY_URL and SHEET_RELAY_KEY in .env (see sheet-relay/README.md).
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });

// Imported after dotenv so the DB client sees DATABASE_URL.
const { eq, and, sql } = await import("drizzle-orm");
const { db } = await import("../src/db/index");
const { usersT, sheetSyncLogT } = await import("../src/db/schema");
const { getStockOptions } = await import("../src/app/(dashboard)/stock/options");
const { parseStockEntry, insertStockEntry } = await import("../src/lib/stock-entry");
const { stockBookLabel } = await import("../src/lib/stock-books");

const RELAY_URL = process.env.SHEET_RELAY_URL ?? "";
const RELAY_KEY = process.env.SHEET_RELAY_KEY ?? "";
const INTERVAL_S = Math.max(15, Number(process.env.SHEET_SYNC_INTERVAL) || 60);
/** Publish at least this often even when nothing changed, so the "synced at" stays honest. */
const REPUBLISH_EVERY_MS = 15 * 60 * 1000;

type InboxRow = {
  uuid: string;
  source: string;
  user_id: number | string | null;
  username: string;
  item: string;
  kept_at: string;
  department: string;
  type: string;
  date: string;
  qty: number | string;
  issued_to: string;
  register: string;
  page_no: string;
  item_status: string;
  remarks: string;
  ids: {
    stock_book_id?: string;
    new_location_id?: number | string;
    department_id?: number | string;
    issued_to_location_id?: number | string;
    stock_book_master_id?: number | string;
  };
};

type Result = { uuid: string; status: "APPLIED" | "ERROR"; message: string; transaction_id?: number };

const log = (...args: unknown[]) =>
  console.log(new Date().toLocaleTimeString("en-IN", { hour12: false }), ...args);

/* ------------------------------------------------------------------ relay */

async function relay<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60_000);
  try {
    // Apps Script answers a POST with a 302 to the result; fetch follows it.
    const res = await fetch(RELAY_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action, key: RELAY_KEY, ...payload }),
      signal: controller.signal,
    });
    const text = await res.text();
    let json: { success?: boolean; message?: string } & T;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(
        `The relay answered with a page, not JSON (HTTP ${res.status}). Is the web app deployed with access "Anyone"?`
      );
    }
    if (!json.success) throw new Error(json.message || `Relay "${action}" failed`);
    return json;
  } finally {
    clearTimeout(timer);
  }
}

/* --------------------------------------------------------------- lookups */

type Options = Awaited<ReturnType<typeof getStockOptions>>;

const norm = (s: unknown) => String(s ?? "").trim().toLowerCase();

/** name → id maps for resolving rows typed into the Sheet by hand. */
function buildLookups(options: Options) {
  const byName = <T extends { id: number }>(list: T[], label: (o: T) => string) =>
    new Map(list.map((o) => [norm(label(o)), o.id]));
  return {
    items: new Map(options.stockBooks.map((b) => [norm(b.name), b.key])),
    itemKeys: new Set(options.stockBooks.map((b) => b.key)),
    departments: byName(options.departments, (d) => d.name),
    locations: byName(options.locations, (l) => l.name),
    registers: byName(options.registers, (r) => registerLabel(r)),
  };
}

function registerLabel(r: Options["registers"][number]) {
  return stockBookLabel({ name: r.name, book_no: r.book_no, volume: r.volume === null ? null : Number(r.volume) });
}

const userCache = new Map<string, number | null>();

async function resolveUser(row: InboxRow): Promise<number | null> {
  const byId = Number(row.user_id);
  const cacheKey = byId > 0 ? `id:${byId}` : `u:${norm(row.username)}`;
  if (userCache.has(cacheKey)) return userCache.get(cacheKey)!;

  const [user] = await db
    .select({ id: usersT.id })
    .from(usersT)
    .where(
      and(
        byId > 0 ? eq(usersT.id, byId) : sql`lower(${usersT.username}) = ${norm(row.username)}`,
        eq(usersT.display, "Y")
      )
    )
    .limit(1);
  const id = user?.id ?? null;
  userCache.set(cacheKey, id);
  return id;
}

/* ----------------------------------------------------------------- apply */

async function applyRow(row: InboxRow, lookups: ReturnType<typeof buildLookups>): Promise<Result> {
  const fail = (message: string): Result => ({ uuid: row.uuid, status: "ERROR", message });

  const userId = await resolveUser(row);
  if (!userId) {
    return fail(
      row.username
        ? `"${row.username}" is not an active user. Put a valid username in the username column.`
        : "No user on this row. Put your username in the username column."
    );
  }

  // The phone sends ids; a hand-typed row only has names, so look those up.
  const ids = row.ids ?? {};
  const pick = (id: unknown, name: string, map: Map<string, number>, what: string) => {
    if (id !== undefined && id !== null && String(id) !== "") return { id: String(id) };
    if (!name.trim()) return { id: "" };
    const found = map.get(norm(name));
    return found ? { id: String(found) } : { error: `${what} "${name}" is not in the ${what} list.` };
  };

  let itemKey = ids.stock_book_id ? String(ids.stock_book_id) : lookups.items.get(norm(row.item)) ?? "";
  if (!itemKey) return fail(row.item ? `Item "${row.item}" is not in the Items list.` : "Choose an item.");
  if (!lookups.itemKeys.has(itemKey) && !/^item:\d+$/.test(itemKey)) {
    // A ledger row the phone picked may have been removed since its snapshot.
    itemKey = lookups.items.get(norm(row.item)) ?? "";
    if (!itemKey) return fail(`Item "${row.item}" no longer has a stock book.`);
  }

  const location = pick(ids.new_location_id, row.kept_at, lookups.locations, "Location");
  const department = pick(ids.department_id, row.department, lookups.departments, "Department");
  const issuedTo = pick(ids.issued_to_location_id, row.issued_to, lookups.locations, "Location");
  const register = pick(ids.stock_book_master_id, row.register, lookups.registers, "Register");
  for (const r of [location, department, issuedTo, register]) if ("error" in r) return fail(r.error!);

  const parsed = parseStockEntry({
    stock_book_id: itemKey,
    new_location_id: location.id,
    department_id: department.id,
    transaction_type: row.type,
    transaction_date: row.date,
    qty: row.qty,
    issued_to_location_id: issuedTo.id,
    stock_book_master_id: register.id,
    stock_book_page_no: row.page_no,
    item_status: row.item_status || "WORKING",
    remarks: row.remarks,
  });
  if ("error" in parsed) return fail(String(parsed.error));

  try {
    const outcome = await db.transaction(async (tx) => {
      // Applied before but never acknowledged (worker stopped mid-pass)?
      const [seen] = await tx
        .select({ txn: sheetSyncLogT.stock_transaction_id })
        .from(sheetSyncLogT)
        .where(eq(sheetSyncLogT.row_uuid, row.uuid))
        .limit(1);
      if (seen) return { id: seen.txn, again: true };

      const id = await insertStockEntry(tx, parsed, userId);
      await tx.insert(sheetSyncLogT).values({ row_uuid: row.uuid, user_id: userId, stock_transaction_id: id });
      return { id, again: false };
    });
    return {
      uuid: row.uuid,
      status: "APPLIED",
      message: outcome.again ? "Already saved earlier" : "Saved to the stock ledger",
      transaction_id: outcome.id,
    };
  } catch (e) {
    return fail((e as Error).message);
  }
}

/* --------------------------------------------------------------- publish */

async function stockLevels() {
  const rows = await db.execute(sql`
    SELECT 'book:' || sb.id AS key,
           COALESCE(im.item_name, 'Item ' || sb.item_id) AS item,
           COALESCE(l.location_name, sb.location, '') AS location,
           COALESCE(sb.current_balance, 0) AS balance,
           COALESCE(g.group_name, '') AS "group"
    FROM stock_book_t sb
    LEFT JOIN item_master_t im ON im.id = sb.item_id
    LEFT JOIN issued_to_master_t l ON l.id = sb.location_id
    LEFT JOIN group_item_name_master_t g ON g.id = im.group_id
    WHERE sb.display = 'Y'
    ORDER BY item, location
  `);
  return (rows as unknown as Record<string, unknown>[]).map((r) => ({ ...r, balance: Number(r.balance) }));
}

function snapshotOf(options: Options, stock: Awaited<ReturnType<typeof stockLevels>>) {
  const groupName = new Map(options.groups.map((g) => [g.id, g.name]));
  return {
    items: options.stockBooks.map((b) => ({
      key: b.key,
      item: b.name,
      group: b.group_id ? groupName.get(b.group_id) ?? "" : "",
      has_ledger: b.has_ledger ? "Y" : "N",
    })),
    stock,
    departments: options.departments,
    locations: options.locations,
    registers: options.registers.map((r) => ({ id: r.id, name: registerLabel(r) })),
    groups: options.groups,
  };
}

/* ------------------------------------------------------------------ pass */

let lastPublished = "";
let lastPublishedAt = 0;

async function syncOnce() {
  const { rows } = await relay<{ rows: InboxRow[] }>("pull");

  let options = await getStockOptions();
  if (rows.length) {
    const lookups = buildLookups(options);
    const results: Result[] = [];
    for (const row of rows) results.push(await applyRow(row, lookups));
    await relay("ack", { results });

    const ok = results.filter((r) => r.status === "APPLIED").length;
    log(`Applied ${ok} of ${rows.length} row(s).`);
    for (const r of results) if (r.status === "ERROR") log(`  ✗ ${r.uuid.slice(0, 8)}: ${r.message}`);
    // New ledger rows may have been opened, so reload before publishing.
    if (ok) options = await getStockOptions();
  }

  const snapshot = snapshotOf(options, await stockLevels());
  const fingerprint = JSON.stringify(snapshot);
  if (fingerprint !== lastPublished || Date.now() - lastPublishedAt > REPUBLISH_EVERY_MS) {
    await relay("publish", { ...snapshot, syncedAt: new Date().toISOString() });
    lastPublished = fingerprint;
    lastPublishedAt = Date.now();
    log(`Published ${snapshot.items.length} items and ${snapshot.stock.length} stock levels to the Sheet.`);
  }
  userCache.clear();
}

async function main() {
  if (!RELAY_URL || !RELAY_KEY) {
    console.error("Set SHEET_RELAY_URL and SHEET_RELAY_KEY in .env first — see sheet-relay/README.md.");
    process.exit(1);
  }

  const watch = process.argv.includes("--watch");
  if (!watch) {
    await syncOnce();
    process.exit(0);
  }

  log(`Syncing with the Google Sheet every ${INTERVAL_S}s. Ctrl+C to stop.`);
  for (;;) {
    try {
      await syncOnce();
    } catch (e) {
      // No internet, Google hiccup, DB restarting — report it and try again next tick.
      log(`Sync failed: ${(e as Error).message}`);
    }
    await new Promise((r) => setTimeout(r, INTERVAL_S * 1000));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
