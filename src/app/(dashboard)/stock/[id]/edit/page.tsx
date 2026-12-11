import { notFound } from "next/navigation";
import StockForm from "../../stock-form";
import { getStockOptions } from "../../options";
import { loadStockEntry } from "../../entry";

export default async function StockEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const txnId = Number(id);
  if (!Number.isInteger(txnId) || txnId <= 0) notFound();

  const [initial, { stockBooks, departments, registers, locations, indentBooks, indents, groups }] =
    await Promise.all([loadStockEntry(txnId), getStockOptions()]);
  if (!initial) notFound();

  return (
    <div className="space-y-6">
      <StockForm
        stockBooks={stockBooks}
        departments={departments}
        registers={registers}
        locations={locations}
        indentBooks={indentBooks}
        indents={indents}
        groups={groups}
        initial={initial}
      />
    </div>
  );
}
