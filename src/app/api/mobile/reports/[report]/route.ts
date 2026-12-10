import { NextResponse, type NextRequest } from "next/server";
import { idParam, notFound, requireModule, type MobileModule } from "@/lib/mobile-api";
import {
  getGroupSummaryFor,
  getLiveStock,
  getStockBalances,
  getStockBook,
  getStockOverview,
  listDaybook,
  listIndents,
  type Period,
} from "@/lib/stock-reports";
import { getStockRows } from "@/app/(dashboard)/stock/list";

/** A YYYY-MM-DD query param, or null. */
function dateParam(sp: URLSearchParams, key: string) {
  const v = sp.get(key) ?? "";
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}

type Loader = (sp: URLSearchParams, period: Period) => Promise<Record<string, unknown> | null>;

/**
 * Every stock report the phone shows, each gated by the menu its web page
 * lives under: the dashboard, balances and item ledgers by Stock; the live
 * register and group summary by Reports; indents and the day book by theirs.
 * A loader returning null means the thing asked for doesn't exist.
 */
const REPORTS: Record<string, { module: MobileModule; load: Loader }> = {
  overview: { module: "stock", load: async (_sp, period) => ({ overview: await getStockOverview(period) }) },
  balances: { module: "stock", load: async () => ({ rows: await getStockBalances() }) },
  ledger: {
    module: "stock",
    load: async (sp) => {
      const id = idParam(sp.get("id") ?? "");
      if (!id) return null;
      const [book, ledger] = await Promise.all([getStockBook(id), getStockRows({ stockBookId: id, limit: 500 })]);
      return book ? { book, rows: ledger.rows } : null;
    },
  },
  live: { module: "reports", load: async () => ({ rows: await getLiveStock() }) },
  groups: { module: "reports", load: async (_sp, period) => ({ rows: await getGroupSummaryFor(period) }) },
  // The web table's per-register line list isn't shown on the phone; leave it behind.
  indents: {
    module: "indent",
    load: async () => ({ rows: (await listIndents()).map(({ lines: _lines, ...row }) => row) }),
  },
  daybook: { module: "daybook", load: async () => ({ rows: await listDaybook() }) },
};

export async function GET(req: NextRequest, { params }: { params: Promise<{ report: string }> }) {
  const report = REPORTS[(await params).report];
  if (!report) return notFound("report");

  const a = await requireModule(report.module);
  if ("error" in a) return a.error;

  const sp = req.nextUrl.searchParams;
  const from = dateParam(sp, "from");
  const to = dateParam(sp, "to");
  // A period needs both ends, the right way round; otherwise it's all time.
  const period: Period = from && to && from <= to ? { from, to } : { from: null, to: null };

  const data = await report.load(sp, period);
  if (!data) return notFound("stock book");
  return NextResponse.json({ success: true, message: "", period, ...data });
}
