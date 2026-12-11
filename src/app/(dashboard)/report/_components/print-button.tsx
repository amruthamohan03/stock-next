"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type PrintOrientation = "portrait" | "landscape";

const ORIENTATIONS: { value: PrintOrientation; label: string }[] = [
  { value: "portrait", label: "Portrait" },
  { value: "landscape", label: "Landscape" },
];

/** Prints the current page. Report output is wrapped in `.printable`; the rest
 *  of the app chrome is hidden by the `@media print` rules in globals.css.
 *
 *  With `orientation` set, a Portrait / Landscape switch sits beside the button
 *  and one unnamed `@page` rule sizes **every** sheet of the printout (and the
 *  PDF saved from it) — so the whole document comes out in the chosen
 *  orientation, never a landscape first sheet followed by portrait ones. The
 *  rule is rendered while the button is mounted, so Ctrl+P honours it too.
 *  Pages with a fixed sheet design (certificates, KFC forms, documents) leave
 *  `orientation` unset and keep the `@page` rule they declare themselves. */
export default function PrintButton({
  label = "Print / PDF",
  orientation,
}: {
  label?: string;
  /** Initial orientation; omit to hide the switch. */
  orientation?: PrintOrientation;
}) {
  const [choice, setChoice] = useState(orientation);

  return (
    <div className="flex items-center gap-2">
      {choice && (
        <>
          <style>{`@media print { @page { size: A4 ${choice}; } }`}</style>
          <div
            role="radiogroup"
            aria-label="Paper orientation"
            className="inline-flex rounded-lg border border-line bg-elevated p-0.5 text-xs font-medium"
          >
            {ORIENTATIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={choice === o.value}
                onClick={() => setChoice(o.value)}
                className={cn(
                  "rounded-md px-2.5 py-1 transition-colors",
                  choice === o.value ? "bg-accent-duo text-white shadow-sm" : "text-muted hover:text-fg",
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
        </>
      )}
      <Button variant="outline" size="sm" type="button" onClick={() => window.print()}>
        <Printer className="h-4 w-4" /> {label}
      </Button>
    </div>
  );
}
