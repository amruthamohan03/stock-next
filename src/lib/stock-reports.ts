import { aliasedTable, and, desc, eq, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  daybookItemT,
  daybookMasterT,
  departmentMasterT,
  groupItemNameMasterT,
  indentItemT,
  indentMasterT,
  issuedToMasterT,
  itemMasterT,
  serviceProvidersT,
  stockBookMasterT,
  stockBookT,
  stockbookTypeT,
  usersT,
} from "@/db/schema";
import type { LiveStockRow } from "@/app/(dashboard)/report/live/live-stock-table";
import type { IndentLine } from "@/app/(dashboard)/indent/indent-table";

/**
 * Stock reports shared by the website and the mobile app (`/api/mobile/reports`).
 * The web pages render these rows in tables; the phone renders them as cards
 * and charts. One query each, so the two can never disagree.
 */

const num = (v: unknown) => Number(v ?? 0);

/** A from–to pair of ISO dates, or neither. */
export type Period = { from: string | null; to: string | null };

/* ------------------------------------------------------------ live stock */

// Ports LiveController::fetchLiveStockData. MySQL → Postgres notes:
//   GROUP_CONCAT(DISTINCT … SEPARATOR ', ')  →  string_agg(DISTINCT …, ', ')
//   SUM(int) comes back as bigint (a string via postgres.js) → coerce with Number().
export async function getLiveStock(): Promise<LiveStockRow[]> {
  const raw = (await db.execute(sql`
    SELECT
      i.id                                                        AS item_id,
      i.item_name,
      COALESCE(SUM(sb.opening_balance), 0)                        AS opening_balance,
      COALESCE(SUM(sb.current_balance), 0)                        AS current_balance,
      COALESCE(SUM(CASE WHEN st.transaction_type = 'RECEIPT' THEN st.receipt_qty ELSE 0 END), 0) AS total_receipt,
      COALESCE(SUM(CASE WHEN st.transaction_type = 'ISSUE'   THEN st.issue_qty   ELSE 0 END), 0) AS total_issued,
      COALESCE(SUM(CASE WHEN st.item_status = 'WORKING'      THEN st.receipt_qty ELSE 0 END), 0) AS working_receipt,
      COALESCE(SUM(CASE WHEN st.item_status = 'NOT WORKING'  THEN st.receipt_qty ELSE 0 END), 0) AS not_working_receipt,
      COALESCE(SUM(CASE WHEN st.transaction_type = 'ISSUE'
                        AND st.issued_to_location_id IS NOT NULL
                        AND st.issued_to_location_id <> 0
                        THEN st.issue_qty ELSE 0 END), 0)         AS transferred_qty,
      string_agg(DISTINCT sb.location, ', ' ORDER BY sb.location) AS locations_list,
      MAX(st.transaction_date)                                    AS last_transaction_date
    FROM item_master_t i
    INNER JOIN stock_book_t sb        ON sb.item_id = i.id
    LEFT  JOIN stock_transaction_t st ON st.stock_book_id = sb.id
    WHERE i.display = 'Y' AND sb.display = 'Y'
    GROUP BY i.id, i.item_name
    ORDER BY i.item_name ASC
  `)) as unknown as Record<string, unknown>[];

  return raw.map((r) => ({
    item_id: num(r.item_id),
    item_name: (r.item_name as string) ?? null,
    opening_balance: num(r.opening_balance),
    current_balance: num(r.current_balance),
    total_receipt: num(r.total_receipt),
    total_issued: num(r.total_issued),
    transferred_qty: num(r.transferred_qty),
    working_receipt: num(r.working_receipt),
    not_working_receipt: num(r.not_working_receipt),
    locations_list: (r.locations_list as string) ?? null,
    last_transaction_date: (r.last_transaction_date as string | Date) ?? null,
  }));
}

/* ------------------------------------------------------- stock balances */

/** Ports StockController::stockBooks — on-hand balance per item and location. */
export function getStockBalances() {
  return db
    .select({
      id: stockBookT.id,
      item_name: itemMasterT.item_name,
      location: stockBookT.location,
      opening_balance: stockBookT.opening_balance,
      current_balance: stockBookT.current_balance,
      updated_at: stockBookT.updated_at,
    })
    .from(stockBookT)
    .leftJoin(itemMasterT, eq(stockBookT.item_id, itemMasterT.id))
    .where(eq(stockBookT.display, "Y"))
    .orderBy(itemMasterT.item_name, stockBookT.location);
}

/** One stock book (item at a location), for the head of its ledger. */
export async function getStockBook(id: number) {
  const [row] = await db
    .select({
      id: stockBookT.id,
      item_name: itemMasterT.item_name,
      location: stockBookT.location,
      opening_balance: stockBookT.opening_balance,
      current_balance: stockBookT.current_balance,
      updated_at: stockBookT.updated_at,
    })
    .from(stockBookT)
    .leftJoin(itemMasterT, eq(stockBookT.item_id, itemMasterT.id))
    .where(and(eq(stockBookT.id, id), eq(stockBookT.display, "Y")))
    .limit(1);
  return row ?? null;
}

/* -------------------------------------------------------- group summary */

export type GroupSummaryRow = {
  group_name: string;
  total_items: number;
  total_indented: number;
  total_received: number;
  total_issued: number;
  total_transferred: number;
  total_written_off: number;
  total_balance: number;
};

/**
 * Group-wise stock summary (Custom Report → Summary). `where` filters stock
 * movements (aliases st, sb, idm, im); `indentWhere` filters indent lines not
 * yet received (aliases ii, idm, im).
 */
export async function getGroupSummary(where: SQL, indentWhere: SQL, orderBy: SQL): Promise<GroupSummaryRow[]> {
  const result = (await db.execute(sql`
    SELECT
      group_name,
      COUNT(DISTINCT item_id) AS total_items,
      COALESCE(SUM(indented), 0) AS total_indented,
      COALESCE(SUM(received), 0) AS total_received,
      COALESCE(SUM(issued), 0) AS total_issued,
      COALESCE(SUM(transferred), 0) AS total_transferred,
      COALESCE(SUM(written_off), 0) AS total_written_off,
      (
        COALESCE(SUM(received), 0) - COALESCE(SUM(issued), 0)
        - COALESCE(SUM(transferred), 0) - COALESCE(SUM(written_off), 0)
      ) AS total_balance
    FROM (
      -- Stock movements. Every quantity lands in exactly one bucket, so the
      -- columns add up: received - issued - transferred - written off = balance.
      SELECT
        COALESCE(gm.group_name, 'Ungrouped') AS group_name,
        sb.item_id AS item_id,
        0 AS indented,
        COALESCE(st.receipt_qty, 0) AS received,
        CASE WHEN st.transaction_type <> 'TRANSFER' THEN COALESCE(st.issue_qty, 0) ELSE 0 END AS issued,
        CASE WHEN st.transaction_type = 'TRANSFER' THEN COALESCE(st.issue_qty, 0) ELSE 0 END AS transferred,
        CASE WHEN st.item_status = 'DELETED' THEN COALESCE(st.receipt_qty, 0) ELSE 0 END AS written_off
      FROM stock_book_t sb
      JOIN stock_transaction_t st ON st.stock_book_id = sb.id
      LEFT JOIN indent_master_t idm ON idm.id = st.indent_id
      LEFT JOIN item_master_t im ON im.id = sb.item_id
      LEFT JOIN group_item_name_master_t gm ON gm.id = im.group_id
      WHERE ${where}

      UNION ALL

      -- Indent lines still waiting to be received. Disjoint from the rows
      -- above by the NOT EXISTS, so nothing is counted twice.
      SELECT
        COALESCE(gm.group_name, 'Ungrouped') AS group_name,
        ii.item_id AS item_id,
        COALESCE(ii.qty_intended, 0) AS indented,
        0 AS received,
        0 AS issued,
        0 AS transferred,
        0 AS written_off
      FROM indent_item_t ii
      JOIN indent_master_t idm ON idm.id = ii.indent_id
      LEFT JOIN item_master_t im ON im.id = ii.item_id
      LEFT JOIN group_item_name_master_t gm ON gm.id = im.group_id
      WHERE ${indentWhere}
        AND NOT EXISTS (
          SELECT 1 FROM stock_transaction_t st2
          WHERE st2.indent_item_id = ii.id AND st2.display = 'Y'
        )
    ) rows
    GROUP BY group_name
    ORDER BY ${orderBy}
  `)) as unknown as Record<string, unknown>[];

  return result.map((r) => ({
    group_name: (r.group_name as string) ?? "Ungrouped",
    total_items: num(r.total_items),
    total_indented: num(r.total_indented),
    total_received: num(r.total_received),
    total_issued: num(r.total_issued),
    total_transferred: num(r.total_transferred),
    total_written_off: num(r.total_written_off),
    total_balance: num(r.total_balance),
  }));
}

/** The group summary with no filter but a period — what the phone shows. */
export function getGroupSummaryFor({ from, to }: Period) {
  const where = [sql`st.display='Y'`];
  const indentWhere = [sql`ii.display='Y'`, sql`idm.display='Y'`];
  if (from && to) {
    where.push(sql`st.transaction_date BETWEEN ${from} AND ${to}`);
    indentWhere.push(sql`idm.indent_date BETWEEN ${from} AND ${to}`);
  }
  return getGroupSummary(sql.join(where, sql` AND `), sql.join(indentWhere, sql` AND `), sql`group_name ASC`);
}

/* -------------------------------------------------------------- overview */

export type StockOverview = Awaited<ReturnType<typeof getStockOverview>>;

/**
 * The stock dashboard: headline figures, movement in the period, twelve
 * months of receipts against issues, and the breakdowns behind them.
 * Every part runs in parallel.
 */
export async function getStockOverview({ from, to }: Period) {
  const inPeriod = from && to ? sql`st.transaction_date BETWEEN ${from} AND ${to}` : sql`TRUE`;
  const lastMonth = to ?? new Date().toISOString().slice(0, 10);

  type R = Record<string, unknown>;
  const run = (q: SQL) => db.execute(q) as unknown as Promise<R[]>;

  const [[totals], months, statuses, types, locations, topItems, low, indents] = await Promise.all([
    run(sql`
      SELECT
        (SELECT count(*) FROM stock_book_t WHERE display = 'Y')                        AS books,
        (SELECT count(DISTINCT item_id) FROM stock_book_t WHERE display = 'Y')         AS items,
        (SELECT count(DISTINCT location) FROM stock_book_t WHERE display = 'Y')        AS locations,
        (SELECT coalesce(sum(current_balance), 0) FROM stock_book_t WHERE display = 'Y') AS on_hand,
        (SELECT count(*) FROM stock_book_t WHERE display = 'Y' AND coalesce(current_balance, 0) <= 0) AS empty_books,
        m.txns, m.received, m.issued, m.transferred, m.written_off
      FROM (
        SELECT count(*) AS txns,
               coalesce(sum(st.receipt_qty), 0) AS received,
               coalesce(sum(st.issue_qty) FILTER (WHERE st.transaction_type <> 'TRANSFER'), 0) AS issued,
               coalesce(sum(st.issue_qty) FILTER (WHERE st.transaction_type = 'TRANSFER'), 0) AS transferred,
               coalesce(sum(st.receipt_qty) FILTER (WHERE st.item_status = 'DELETED'), 0) AS written_off
        FROM stock_transaction_t st
        WHERE st.display = 'Y' AND ${inPeriod}
      ) m
    `),
    run(sql`
      SELECT to_char(m, 'YYYY-MM') AS month,
             coalesce(sum(st.receipt_qty), 0) AS received,
             coalesce(sum(st.issue_qty), 0)   AS issued
      FROM generate_series(
             date_trunc('month', ${lastMonth}::date) - interval '11 months',
             date_trunc('month', ${lastMonth}::date),
             interval '1 month') AS m
      LEFT JOIN stock_transaction_t st
             ON st.display = 'Y' AND date_trunc('month', st.transaction_date) = m
      GROUP BY m
      ORDER BY m
    `),
    // 'NOT WORKING' and 'NOT_WORKING' are both in the data; count them as one.
    run(sql`
      SELECT upper(replace(coalesce(st.item_status, 'WORKING'), '_', ' ')) AS label,
             count(*) AS entries,
             coalesce(sum(st.receipt_qty), 0) AS qty
      FROM stock_transaction_t st
      WHERE st.display = 'Y' AND st.transaction_type = 'RECEIPT' AND ${inPeriod}
      GROUP BY 1
      ORDER BY 3 DESC
    `),
    run(sql`
      SELECT st.transaction_type AS label,
             count(*) AS entries,
             coalesce(sum(coalesce(st.receipt_qty, 0) + coalesce(st.issue_qty, 0)), 0) AS qty
      FROM stock_transaction_t st
      WHERE st.display = 'Y' AND ${inPeriod}
      GROUP BY 1
      ORDER BY 3 DESC
    `),
    run(sql`
      SELECT sb.location AS label, count(*) AS books, coalesce(sum(sb.current_balance), 0) AS qty
      FROM stock_book_t sb
      WHERE sb.display = 'Y'
      GROUP BY 1
      ORDER BY 3 DESC
      LIMIT 8
    `),
    run(sql`
      SELECT i.item_name AS label, coalesce(sum(sb.current_balance), 0) AS qty
      FROM stock_book_t sb
      JOIN item_master_t i ON i.id = sb.item_id AND i.display = 'Y'
      WHERE sb.display = 'Y'
      GROUP BY i.id, i.item_name
      ORDER BY 2 DESC, 1
      LIMIT 6
    `),
    run(sql`
      SELECT sb.id, i.item_name, sb.location, coalesce(sb.current_balance, 0) AS qty
      FROM stock_book_t sb
      LEFT JOIN item_master_t i ON i.id = sb.item_id
      WHERE sb.display = 'Y' AND coalesce(sb.current_balance, 0) <= 1
      ORDER BY sb.current_balance, i.item_name
      LIMIT 10
    `),
    run(sql`
      SELECT coalesce(status, 'CREATED') AS label, count(*) AS entries
      FROM indent_master_t
      WHERE display = 'Y'
      GROUP BY 1
    `),
  ]);

  const breakdown = (rows: R[]) =>
    rows.map((r) => ({ label: String(r.label ?? "—"), entries: num(r.entries), qty: num(r.qty) }));

  return {
    totals: Object.fromEntries(Object.entries(totals ?? {}).map(([k, v]) => [k, num(v)])) as Record<
      | "books"
      | "items"
      | "locations"
      | "on_hand"
      | "empty_books"
      | "txns"
      | "received"
      | "issued"
      | "transferred"
      | "written_off",
      number
    >,
    months: months.map((r) => ({ month: String(r.month), received: num(r.received), issued: num(r.issued) })),
    statuses: breakdown(statuses),
    types: breakdown(types),
    locations: locations.map((r) => ({ label: String(r.label ?? "—"), books: num(r.books), qty: num(r.qty) })),
    topItems: topItems.map((r) => ({ label: String(r.label ?? "—"), qty: num(r.qty) })),
    low: low.map((r) => ({
      id: num(r.id),
      item_name: (r.item_name as string) ?? null,
      location: (r.location as string) ?? null,
      qty: num(r.qty),
    })),
    indents: breakdown(indents),
  };
}

/* --------------------------------------------------------------- indents */

/** The indent list: one row per indent with its line count, quantity and registers. */
export function listIndents() {
  return db
    .select({
      id: indentMasterT.id,
      indent_no: indentMasterT.indent_no,
      indent_date: indentMasterT.indent_date,
      purpose: indentMasterT.purpose,
      status: indentMasterT.status,
      item_type: indentMasterT.item_type,
      department_name: departmentMasterT.department_name,
      has_bill: sql<boolean>`(${indentMasterT.bill_path} is not null)`,
      item_count: sql<number>`count(${indentItemT.id})::int`,
      total_qty: sql<number>`coalesce(sum(${indentItemT.qty_intended}),0)::int`,
      // One entry per line: its register, item (group name, else item name) and
      // page. The web table groups these by register.
      lines: sql<IndentLine[]>`coalesce(json_agg(json_build_object(
        'book', ${stockBookMasterT.book_name},
        'item', coalesce(${groupItemNameMasterT.group_name}, ${itemMasterT.item_name}),
        'page', ${indentItemT.stock_book_page_no}
      ) order by ${stockBookMasterT.book_name}, ${indentItemT.sl_no}) filter (where ${indentItemT.id} is not null), '[]')`,
    })
    .from(indentMasterT)
    .leftJoin(departmentMasterT, eq(indentMasterT.department_id, departmentMasterT.id))
    .leftJoin(indentItemT, and(eq(indentItemT.indent_id, indentMasterT.id), eq(indentItemT.display, "Y")))
    .leftJoin(stockBookMasterT, eq(indentItemT.stock_book_master_id, stockBookMasterT.id))
    .leftJoin(groupItemNameMasterT, eq(indentItemT.group_id, groupItemNameMasterT.id))
    .leftJoin(itemMasterT, eq(indentItemT.item_id, itemMasterT.id))
    .where(eq(indentMasterT.display, "Y"))
    .groupBy(
      indentMasterT.id,
      indentMasterT.indent_no,
      indentMasterT.indent_date,
      indentMasterT.purpose,
      indentMasterT.status,
      indentMasterT.item_type,
      departmentMasterT.department_name
    )
    .orderBy(desc(indentMasterT.id));
}

/* -------------------------------------------------------------- day book */

/** Day Book entries with their receipt/issue line counts and amounts. */
export function listDaybook() {
  const verifier = aliasedTable(usersT, "verifier");
  return db
    .select({
      id: daybookMasterT.id,
      page_no: daybookMasterT.page_no,
      stockbook_name: stockbookTypeT.name,
      document_date: daybookMasterT.document_date,
      provider_name: serviceProvidersT.provider_name,
      issued_to_name: issuedToMasterT.location_name,
      invoice_ref: daybookMasterT.invoice_ref,
      verifier_name: verifier.full_name,
      receipt_lines: sql<number>`count(*) filter (where ${daybookItemT.transaction_type} = 'RECEIPT')::int`,
      issue_lines: sql<number>`count(*) filter (where ${daybookItemT.transaction_type} = 'ISSUE')::int`,
      total_receipt_amt: sql<number>`coalesce(sum(${daybookItemT.receipt_amount_rs}), 0)::float8`,
      total_issue_amt: sql<number>`coalesce(sum(${daybookItemT.issue_amount_rs}), 0)::float8`,
    })
    .from(daybookMasterT)
    .leftJoin(stockbookTypeT, eq(stockbookTypeT.id, daybookMasterT.stockbook_type_id))
    .leftJoin(serviceProvidersT, eq(serviceProvidersT.id, daybookMasterT.service_provider_id))
    .leftJoin(issuedToMasterT, eq(issuedToMasterT.id, daybookMasterT.issued_to_id))
    .leftJoin(verifier, eq(verifier.id, daybookMasterT.verifier_id))
    .leftJoin(daybookItemT, and(eq(daybookItemT.daybook_id, daybookMasterT.id), eq(daybookItemT.display, "Y")))
    .where(eq(daybookMasterT.display, "Y"))
    .groupBy(
      daybookMasterT.id,
      daybookMasterT.page_no,
      stockbookTypeT.name,
      daybookMasterT.document_date,
      serviceProvidersT.provider_name,
      issuedToMasterT.location_name,
      daybookMasterT.invoice_ref,
      verifier.full_name
    )
    .orderBy(desc(daybookMasterT.document_date), desc(daybookMasterT.id));
}
