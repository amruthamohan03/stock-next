import { apiGet, type StockRow } from "./api";
import type { GradName } from "./ui";
import type { IconName } from "./kit";

/**
 * Typed calls to `/api/mobile/reports/*` and the period choices the report
 * screens offer. Shapes mirror `src/lib/stock-reports.ts` on the server.
 */

/* --------------------------------------------------------------- period */

export type PeriodKey = "all" | "month" | "quarter" | "academic" | "financial";

export const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: "all", label: "All time" },
  { key: "month", label: "This month" },
  { key: "quarter", label: "Last 3 months" },
  { key: "academic", label: "Academic year" },
  { key: "financial", label: "Financial year" },
];

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * The dates a period covers, ending today. The academic year runs June–May
 * (as on the web reports); the financial year April–March.
 */
export function periodRange(key: PeriodKey, today = new Date()): { from: string; to: string } | null {
  const y = today.getFullYear();
  const m = today.getMonth(); // 0-based
  switch (key) {
    case "month":
      return { from: iso(new Date(y, m, 1)), to: iso(today) };
    case "quarter":
      return { from: iso(new Date(y, m - 2, 1)), to: iso(today) };
    case "academic":
      return { from: iso(new Date(m >= 5 ? y : y - 1, 5, 1)), to: iso(today) };
    case "financial":
      return { from: iso(new Date(m >= 3 ? y : y - 1, 3, 1)), to: iso(today) };
    default:
      return null;
  }
}

function reportUrl(report: string, period?: PeriodKey, extra?: Record<string, string>) {
  const q = new URLSearchParams(extra);
  const range = period ? periodRange(period) : null;
  if (range) {
    q.set("from", range.from);
    q.set("to", range.to);
  }
  const qs = q.toString();
  return `/api/mobile/reports/${report}${qs ? `?${qs}` : ""}`;
}

/* -------------------------------------------------------------- reports */

export type Breakdown = { label: string; entries: number; qty: number };

export type StockOverview = {
  totals: Record<
    "books" | "items" | "locations" | "on_hand" | "empty_books" | "txns" | "received" | "issued" | "transferred" | "written_off",
    number
  >;
  months: { month: string; received: number; issued: number }[];
  statuses: Breakdown[];
  types: Breakdown[];
  locations: { label: string; books: number; qty: number }[];
  topItems: { label: string; qty: number }[];
  low: { id: number; item_name: string | null; location: string | null; qty: number }[];
  indents: Breakdown[];
};

export type StockBalance = {
  id: number;
  item_name: string | null;
  location: string | null;
  opening_balance: number | null;
  current_balance: number | null;
  updated_at: string | null;
};

export type LiveStock = {
  item_id: number;
  item_name: string | null;
  opening_balance: number;
  current_balance: number;
  total_receipt: number;
  total_issued: number;
  transferred_qty: number;
  working_receipt: number;
  not_working_receipt: number;
  locations_list: string | null;
  last_transaction_date: string | null;
};

export type GroupSummary = {
  group_name: string;
  total_items: number;
  total_indented: number;
  total_received: number;
  total_issued: number;
  total_transferred: number;
  total_written_off: number;
  total_balance: number;
};

export type Indent = {
  id: number;
  indent_no: string | null;
  indent_date: string | null;
  purpose: string | null;
  status: string | null;
  item_type: string | null;
  department_name: string | null;
  has_bill: boolean;
  item_count: number;
  total_qty: number;
};

export type DaybookEntry = {
  id: number;
  page_no: string | null;
  stockbook_name: string | null;
  document_date: string | null;
  provider_name: string | null;
  issued_to_name: string | null;
  invoice_ref: string | null;
  verifier_name: string | null;
  receipt_lines: number;
  issue_lines: number;
  total_receipt_amt: number;
  total_issue_amt: number;
};

export const fetchOverview = (period: PeriodKey) => apiGet<{ overview: StockOverview }>(reportUrl("overview", period));
export const fetchBalances = () => apiGet<{ rows: StockBalance[] }>(reportUrl("balances"));
export const fetchItemLedger = (id: number) =>
  apiGet<{ book: StockBalance; rows: StockRow[] }>(reportUrl("ledger", undefined, { id: String(id) }));
export const fetchLiveStock = () => apiGet<{ rows: LiveStock[] }>(reportUrl("live"));
export const fetchGroupSummary = (period: PeriodKey) => apiGet<{ rows: GroupSummary[] }>(reportUrl("groups", period));
export const fetchIndents = () => apiGet<{ rows: Indent[] }>(reportUrl("indents"));
export const fetchDaybook = () => apiGet<{ rows: DaybookEntry[] }>(reportUrl("daybook"));

/* -------------------------------------------------------------- labels */

/** Transaction types: colour and icon. */
export const TXN_TYPE: Record<string, { label: string; color: string; icon: IconName }> = {
  RECEIPT: { label: "Receipt", color: "#22c55e", icon: "arrow-down" },
  ISSUE: { label: "Issue", color: "#f59e0b", icon: "arrow-up" },
  TRANSFER: { label: "Transfer", color: "#38bdf8", icon: "swap-horizontal" },
  ADJUSTMENT: { label: "Adjustment", color: "#a78bfa", icon: "options" },
  BROUGHT_FORWARD: { label: "Brought forward", color: "#22d3ee", icon: "play-forward" },
};
export const txnType = (v: string | null) =>
  TXN_TYPE[v ?? ""] ?? { label: (v ?? "Other").replace(/_/g, " "), color: "#93b3bf", icon: "ellipse" as IconName };

/** Item condition on receipt. */
export const ITEM_STATUS: Record<string, { label: string; color: string }> = {
  WORKING: { label: "Working", color: "#22c55e" },
  "NOT WORKING": { label: "Not working", color: "#f59e0b" },
  DAMAGED: { label: "Damaged", color: "#f43f5e" },
  CONDEMNED: { label: "Condemned", color: "#94a3b8" },
  DELETED: { label: "Written off", color: "#f43f5e" },
};
export const itemStatus = (v: string | null) => {
  const key = (v ?? "WORKING").replace(/_/g, " ").toUpperCase();
  return ITEM_STATUS[key] ?? { label: key, color: "#93b3bf" };
};

/** Indent workflow, in order. */
export const INDENT_STATUS: Record<string, { label: string; color: string; grad: GradName; icon: IconName }> = {
  CREATED: { label: "Created", color: "#38bdf8", grad: "blue", icon: "create" },
  VERIFIED: { label: "Verified", color: "#a78bfa", grad: "violet", icon: "checkmark-circle" },
  PASSED: { label: "Passed", color: "#22d3ee", grad: "cyan", icon: "thumbs-up" },
  ISSUED: { label: "Issued", color: "#f59e0b", grad: "amber", icon: "send" },
  RECEIVED: { label: "Received", color: "#22c55e", grad: "green", icon: "checkmark-done" },
};
export const indentStatus = (v: string | null) => INDENT_STATUS[v ?? ""] ?? INDENT_STATUS.CREATED;

/** "2026-10" → "Oct" (and the year on January, so the axis reads across a year end). */
export function monthLabel(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, (m || 1) - 1, 1);
  const short = d.toLocaleDateString("en-IN", { month: "short" });
  return m === 1 ? `${short} ${String(y).slice(-2)}` : short;
}

/** 12345.5 → "₹12,345.50" */
export const rupees = (n: number) =>
  `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
