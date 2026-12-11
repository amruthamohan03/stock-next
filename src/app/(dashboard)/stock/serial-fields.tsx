"use client";

import { useState } from "react";
import { ListOrdered } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { cn } from "@/lib/utils";
import { expandRange } from "@/lib/serial-range";

/** One unit's row in the form. `location_id` "" = the stock book's location. */
export type UnitDraft = { id?: number; serial_no: string; location_id: string };

const blank = (): UnitDraft => ({ serial_no: "", location_id: "" });

/** The first `count` rows, padded with blanks — what the form shows and saves. */
export function unitRows(units: UnitDraft[], count: number) {
  return Array.from({ length: count }, (_, i) => units[i] ?? blank());
}

const MODES = [
  { value: "continuous", label: "Continuous" },
  { value: "individual", label: "Individual" },
] as const;

/**
 * Serial number and location for each unit of a receipt — one row per unit,
 * so the row count follows the quantity. "Continuous" fills the rows from a
 * prefix and a starting number (LAB-PC-001, -002, …); "Individual" is typing
 * each one. Either way every row stays editable, and each unit can be put at
 * its own location; left blank it stays at the stock book's location.
 */
export default function SerialFields({
  count,
  units,
  onChange,
  locationOpts,
}: {
  count: number;
  units: UnitDraft[];
  onChange: (units: UnitDraft[]) => void;
  locationOpts: { value: string; label: string }[];
}) {
  const [mode, setMode] = useState<"continuous" | "individual">("continuous");
  const [prefix, setPrefix] = useState("");
  const [start, setStart] = useState("1");
  const [allAt, setAllAt] = useState("");
  const [rangeError, setRangeError] = useState("");

  const rows = unitRows(units, count);
  const setRow = (i: number, patch: Partial<UnitDraft>) =>
    onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const fill = () => {
    const serials = expandRange(prefix, start, count);
    if (!serials) return setRangeError("The starting number must be digits only, e.g. 001.");
    setRangeError("");
    onChange(rows.map((r, i) => ({ ...r, serial_no: serials[i] })));
  };

  const locOpts = [{ value: "", label: "Same as stock book" }, ...locationOpts];
  const filled = rows.filter((r) => r.serial_no.trim()).length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <Label>Numbering</Label>
          <div role="radiogroup" className="flex rounded-lg border border-line bg-elevated p-0.5 text-sm font-medium">
            {MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                role="radio"
                aria-checked={mode === m.value}
                onClick={() => setMode(m.value)}
                className={cn(
                  "flex-1 rounded-md px-3 py-1.5 transition-colors",
                  mode === m.value ? "bg-accent-duo text-white shadow-sm" : "text-muted hover:text-fg"
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
        {mode === "continuous" && (
          <>
            <div>
              <Label>Prefix</Label>
              <Input value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="e.g. LAB-PC-" />
            </div>
            <div>
              <Label>Starting No</Label>
              <Input value={start} onChange={(e) => setStart(e.target.value)} placeholder="e.g. 001" inputMode="numeric" />
            </div>
            <div className="flex items-end">
              <Button type="button" variant="outline" onClick={fill} disabled={count === 0} className="w-full">
                <ListOrdered className="h-4 w-4" /> Fill {count} serial{count === 1 ? "" : "s"}
              </Button>
            </div>
          </>
        )}
        <div className={mode === "continuous" ? "lg:col-start-1" : ""}>
          <Label>Put every unit at</Label>
          <SearchableSelect
            value={allAt}
            onChange={(v) => {
              setAllAt(v);
              onChange(rows.map((r) => ({ ...r, location_id: v })));
            }}
            options={locOpts}
            placeholder="Same as stock book"
          />
        </div>
      </div>
      {rangeError && <p className="text-sm text-red-500">{rangeError}</p>}
      {mode === "continuous" && prefix + start && count > 0 && (
        <p className="text-xs text-muted">
          Fills {expandRange(prefix, start, 1)?.[0] ?? "—"}
          {count > 1 && <> … {expandRange(prefix, start, count)?.[count - 1] ?? "—"}</>}. Each row stays editable.
        </p>
      )}

      {count === 0 ? (
        <p className="text-sm text-faint">Enter the quantity first — one serial number per unit.</p>
      ) : (
        <div className="rounded-lg border border-line">
          <div className="flex items-center justify-between border-b border-line bg-elevated px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
            <span>Units</span>
            <span className={filled === count ? "text-emerald-500" : "text-amber-500"}>
              {filled} / {count} entered
            </span>
          </div>
          <div className="max-h-[26rem] divide-y divide-line/60 overflow-y-auto">
            {rows.map((r, i) => (
              <div key={i} className="grid grid-cols-[2.5rem_1fr] items-center gap-3 px-3 py-2 sm:grid-cols-[2.5rem_1fr_1fr]">
                <span className="text-center text-xs tabular-nums text-faint">{i + 1}</span>
                <Input
                  value={r.serial_no}
                  onChange={(e) => setRow(i, { serial_no: e.target.value })}
                  placeholder={`Serial no of unit ${i + 1}`}
                  aria-label={`Serial number ${i + 1}`}
                />
                <div className="col-start-2 sm:col-start-auto">
                  <SearchableSelect
                    value={r.location_id}
                    onChange={(v) => setRow(i, { location_id: v })}
                    options={locOpts}
                    placeholder="Same as stock book"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
