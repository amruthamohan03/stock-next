/**
 * Serial-number helpers safe to use in the browser (no database imports).
 * The phone has its own copy in mobile/src/serials.ts — keep the two alike.
 */

/** Most units one stock entry may carry serials for. */
export const MAX_SERIALS = 500;

/**
 * A continuous run of serials: `expandRange("LAB-PC-", "008", 3)` →
 * LAB-PC-008, LAB-PC-009, LAB-PC-010. Leading zeros in `start` set the width,
 * which grows if the run outgrows it. Returns null when `start` isn't a number.
 */
export function expandRange(prefix: string, start: string, count: number, suffix = ""): string[] | null {
  const digits = start.trim();
  if (!/^\d+$/.test(digits)) return null;
  const first = BigInt(digits);
  return Array.from({ length: Math.max(0, count) }, (_, i) =>
    `${prefix}${(first + BigInt(i)).toString().padStart(digits.length, "0")}${suffix}`
  );
}
