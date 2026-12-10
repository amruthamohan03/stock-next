import { getLiveStock } from "@/lib/stock-reports";
import LiveStockTable from "./live-stock-table";

// Ports LiveController — the query lives in stock-reports.ts, shared with the mobile app.
export default async function LiveStockPage() {
  return <LiveStockTable rows={await getLiveStock()} />;
}
