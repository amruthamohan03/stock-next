"use client";

import DataTable, { type Column } from "@/components/data-table";
import type { SerialRow } from "@/lib/stock-serials";

const COLUMNS: Column<SerialRow>[] = [
  { key: "_sl", label: "#", render: (_r, i) => <span className="tabular-nums text-faint">{i + 1}</span> },
  { key: "serial_no", label: "Serial No", render: (r) => <span className="font-medium text-fg">{r.serial_no}</span> },
  { key: "location", label: "Location", value: (r) => r.location ?? r.book_location },
];

/** The serial-numbered units an entry brought in, each with where it is now. */
export default function UnitTable({ rows }: { rows: SerialRow[] }) {
  return (
    <DataTable
      title="Serial Numbers"
      subtitle={`${rows.length} ${rows.length === 1 ? "unit" : "units"} · locations can be changed per unit in the mobile app or by editing this entry`}
      columns={COLUMNS}
      rows={rows}
    />
  );
}
