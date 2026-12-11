import { apiGet, apiRequest } from "./api";

/**
 * Serial-numbered units — the phone's side of `/api/stock/serials`.
 * `expandRange` and MAX_SERIALS mirror src/lib/serial-range.ts on the server;
 * keep the two alike.
 */

export const MAX_SERIALS = 500;

/** One unit as the entry form sends it; no location = the stock book's. */
export type UnitInput = { serial_no: string; location_id?: string };

export type SerialUnit = {
  id: number;
  serial_no: string;
  stock_transaction_id: number;
  transaction_date: string;
  item_name: string | null;
  location_id: number | null;
  location: string | null;
  book_location: string | null;
  item_status: string | null;
  /** The entry's description of the article. */
  description: string | null;
};

export type SerialPage = {
  rows: SerialUnit[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
};

/** "LAB-PC-" + "008" × 3 → LAB-PC-008, LAB-PC-009, LAB-PC-010. Null when start isn't digits. */
export function expandRange(prefix: string, start: string, count: number): string[] | null {
  const digits = start.trim();
  if (!/^\d+$/.test(digits)) return null;
  const first = Number(digits);
  if (!Number.isSafeInteger(first + count)) return null;
  return Array.from({ length: Math.max(0, count) }, (_, i) =>
    `${prefix}${String(first + i).padStart(digits.length, "0")}`
  );
}

export function fetchSerials(search: string, page: number, pageSize = 25) {
  const q = new URLSearchParams({ search, page: String(page), pageSize: String(pageSize) });
  return apiGet<SerialPage>(`/api/stock/serials?${q.toString()}`);
}

export const updateSerial = (id: number, serial_no: string, location_id: string) =>
  apiRequest("/api/stock/serials", { method: "PATCH", body: { id, serial_no, location_id } });
