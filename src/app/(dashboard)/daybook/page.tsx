import { listDaybook } from "@/lib/stock-reports";
import DaybookForm from "./daybook-form";
import DaybookTable from "./daybook-table";
import { getDaybookOptions } from "./options";

// Ports DaybookController::index — create form + list of Day Book entries.
export default async function DaybookPage() {
  const [rows, options] = await Promise.all([listDaybook(), getDaybookOptions()]);

  return (
    <div className="space-y-6">
      <DaybookForm {...options} />
      <DaybookTable rows={rows} />
    </div>
  );
}
