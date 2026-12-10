import { getStockBalances } from "@/lib/stock-reports";
import StockBooksTable from "./stockbooks-table";

// Ports StockController::stockBooks — the per-item/location on-hand balance list.
export default async function StockBooksPage() {
  return <StockBooksTable rows={await getStockBalances()} />;
}
