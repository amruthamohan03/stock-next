import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { stockTransactionT } from "@/db/schema";
import { listSerials } from "@/lib/stock-serials";
import type { StockInitial } from "./stock-form";

const iso = (d: string | Date | null | undefined) => {
  if (!d) return "";
  const s = String(d);
  return s.length >= 10 ? s.slice(0, 10) : s;
};

/**
 * A stored entry in the shape the entry form edits and `PUT /api/stock`
 * takes back — the web edit page and `GET /api/stock/[id]` (the phone's edit
 * screen) both read it from here. Null when the entry doesn't exist.
 */
export async function loadStockEntry(txnId: number): Promise<StockInitial | null> {
  const [[txn], { rows: units }] = await Promise.all([
    db
      .select()
      .from(stockTransactionT)
      .where(and(eq(stockTransactionT.id, txnId), eq(stockTransactionT.display, "Y")))
      .limit(1),
    listSerials({ transactionId: txnId, limit: 1000 }),
  ]);
  if (!txn) return null;

  // Reconstruct the quantity the form works with from the stored columns.
  // Receipt/Issue use a positive number; only Adjustment is signed.
  const receipt = txn.receipt_qty ?? 0;
  const issue = txn.issue_qty ?? 0;
  const type = ["RECEIPT", "ISSUE", "ADJUSTMENT"].includes(txn.transaction_type)
    ? txn.transaction_type
    : "ADJUSTMENT";
  const qty =
    type === "RECEIPT" ? receipt : type === "ISSUE" ? issue : receipt > 0 ? receipt : -issue;

  return {
    id: txn.id,
    stock_book_id: `book:${txn.stock_book_id}`,
    stock_book_master_id: txn.stock_book_master_id ? String(txn.stock_book_master_id) : "",
    stock_book_page_no: txn.stock_book_page_no ? String(txn.stock_book_page_no) : "",
    issued_to_location_id: txn.issued_to_location_id ? String(txn.issued_to_location_id) : "",
    no_indent_entry: txn.no_indent_entry === "Y" ? "Y" : "N",
    indent_id: txn.indent_id ? String(txn.indent_id) : "",
    // Rebuilt from the stored type + id, the same encoding the form sends.
    source:
      txn.source_type === "STOCK"
        ? "stock"
        : txn.source_type === "DEPARTMENT" && txn.transferred_from_department_id
          ? `dept:${txn.transferred_from_department_id}`
          : txn.transferred_from_location_id
            ? `loc:${txn.transferred_from_location_id}`
            : "",
    department_id: txn.department_id ? String(txn.department_id) : "",
    transaction_type: type,
    transaction_date: iso(txn.transaction_date),
    qty: String(qty),
    voucher_no: txn.voucher_no ?? "",
    voucher_date: iso(txn.voucher_date),
    item_status: txn.item_status ?? "WORKING",
    make: txn.make ?? "",
    model: txn.model ?? "",
    serial_no: txn.serial_no ?? "",
    // A one-unit entry from before units were tracked opens with its free-text
    // serial as that unit, so saving it starts tracking it.
    serials: units.length
      ? units.map((u) => ({
          id: u.id,
          serial_no: u.serial_no,
          location_id: u.location_id ? String(u.location_id) : "",
        }))
      : txn.serial_no && qty === 1
        ? [{ serial_no: txn.serial_no, location_id: "" }]
        : [],
    description: txn.description ?? "",
    remarks: txn.remarks ?? "",
  };
}
