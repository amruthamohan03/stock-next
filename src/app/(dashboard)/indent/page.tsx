import { listIndents } from "@/lib/stock-reports";
import IndentForm from "./indent-form";
import IndentTable from "./indent-table";
import { getIndentOptions } from "./options";

export default async function IndentPage() {
  const [{ groups, items, makes, models, books, departments, stockBooks }, rows] =
    await Promise.all([getIndentOptions(), listIndents()]);

  return (
    <div className="space-y-6">
      <IndentForm
        groups={groups}
        items={items}
        makes={makes}
        models={models}
        books={books}
        departments={departments}
        stockBooks={stockBooks}
      />
      <IndentTable rows={rows} />
    </div>
  );
}
