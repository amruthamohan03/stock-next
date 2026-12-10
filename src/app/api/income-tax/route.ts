import { NextResponse, type NextRequest } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { incomeTaxStatementT } from "@/db/schema";
import { authorise, reply } from "@/lib/income-tax-api";
import { ownedBy } from "@/lib/rbac";
import type { SessionUser } from "@/lib/session";
import { isYearLocked } from "@/lib/income-tax-queries";
import {
  RULES,
  computeTax,
  isValidPan,
  normalizeTaxData,
  toRegime,
  toTaxCategory,
  submittedDateError,
  toTaxStatus,
} from "@/lib/income-tax";

/**
 * Anticipatory income tax statements. The client sends the raw salary and
 * deduction figures; the tax is always recomputed here so a tampered or stale
 * preview can never become the saved figure.
 */

type Body = {
  id?: number;
  financial_year?: string;
  staff_id?: string | number | null;
  employee_name?: string;
  designation?: string;
  pan?: string;
  pen?: string;
  father_name?: string;
  office?: string;
  category?: string;
  regime?: string;
  data?: unknown;
  /** true = save and submit in one step, dated `submitted_on` ("YYYY-MM-DD"). */
  submit?: unknown;
  submitted_on?: unknown;
};

const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max) || null;

/** Validate the body and build the row; a string is the validation error. */
function buildRow(body: Body) {
  const employee_name = str(body.employee_name, 150);
  if (!employee_name) return "Employee name is required.";

  const financial_year = String(body.financial_year ?? "");
  if (!RULES[financial_year]) return `Tax rules for ${financial_year || "that year"} are not available.`;

  const pan = str(body.pan, 10)?.toUpperCase() ?? null;
  if (pan && !isValidPan(pan)) return "PAN must look like ABCDE1234F.";

  const staffId = Number(body.staff_id);
  const category = toTaxCategory(body.category);
  const regime = toRegime(body.regime);
  const data = normalizeTaxData(body.data);
  const r = computeTax(data, regime, category, financial_year);

  return {
    financial_year,
    staff_id: Number.isInteger(staffId) && staffId > 0 ? staffId : null,
    employee_name,
    designation: str(body.designation, 150),
    pan,
    pen: str(body.pen, 20),
    father_name: str(body.father_name, 150),
    office: str(body.office, 255),
    category,
    regime,
    data,
    gross_income: String(r.gross_salary),
    taxable_income: String(r.taxable_income),
    total_tax: String(r.net_tax),
    tax_paid: String(r.tax_paid),
    balance_tax: String(r.balance),
  };
}

/** One live statement per staff member per year — a second would double-count TDS. */
async function duplicateOf(staffId: number | null, fy: string, exceptId = 0) {
  if (!staffId) return false;
  const [row] = await db
    .select({ id: incomeTaxStatementT.id })
    .from(incomeTaxStatementT)
    .where(
      and(
        eq(incomeTaxStatementT.staff_id, staffId),
        eq(incomeTaxStatementT.financial_year, fy),
        eq(incomeTaxStatementT.display, "Y"),
        ne(incomeTaxStatementT.id, exceptId)
      )
    )
    .limit(1);
  return !!row;
}

const DUPLICATE = "This employee already has a statement for that year — edit that one instead.";
const FAILED = "The statement could not be saved. Please try again.";
const lockedMsg = (fy: string) => `FY ${fy} is locked. Unlock the year to make changes.`;

/**
 * Live statement the user may touch: their own, or any for Super Admin.
 * Someone else's statement is treated as missing rather than forbidden, so
 * ids can't be probed.
 */
const reachable = (id: number, user: SessionUser) =>
  and(
    eq(incomeTaxStatementT.id, id),
    eq(incomeTaxStatementT.display, "Y"),
    ownedBy(user, incomeTaxStatementT)
  );

/** Year and status of a reachable statement, or null when it is gone. */
async function currentOf(id: number, user: SessionUser) {
  const [row] = await db
    .select({ fy: incomeTaxStatementT.financial_year, status: incomeTaxStatementT.status })
    .from(incomeTaxStatementT)
    .where(reachable(id, user))
    .limit(1);
  return row ? { fy: row.fy, status: toTaxStatus(row.status) } : null;
}

const SUBMITTED_MSG =
  "This statement is submitted. Ask someone who can approve income tax to reopen it as a draft first.";

/**
 * Columns for a submit: the date the user chose (not in the future) and who
 * submitted. A draft save leaves them alone. A string is the validation error.
 */
function statusFields(body: { submit?: unknown; submitted_on?: unknown }, user: SessionUser) {
  if (body.submit !== true) return {};
  const error = submittedDateError(body.submitted_on);
  if (error) return error;
  return { status: "SUBMITTED" as const, submitted_at: String(body.submitted_on), submitted_by: user.id };
}

export async function POST(req: NextRequest) {
  const session = await authorise("add");
  if (session instanceof NextResponse) return session;

  const body = (await req.json().catch(() => ({}))) as Body;
  const row = buildRow(body);
  if (typeof row === "string") return reply(400, row);
  const status = statusFields(body, session);
  if (typeof status === "string") return reply(400, status);
  if (await isYearLocked(row.financial_year)) return reply(409, lockedMsg(row.financial_year));
  if (await duplicateOf(row.staff_id, row.financial_year)) return reply(409, DUPLICATE);

  try {
    const [saved] = await db
      .insert(incomeTaxStatementT)
      .values({
        ...row,
        status: "DRAFT",
        ...status,
        created_by: session.id,
        updated_by: session.id,
        display: "Y",
      })
      .returning({ id: incomeTaxStatementT.id });
    return reply(200, body.submit === true ? "Income tax statement submitted" : "Saved as draft", {
      data: { id: saved.id },
    });
  } catch (e) {
    console.error("income-tax POST", e);
    return reply(500, FAILED);
  }
}

export async function PUT(req: NextRequest) {
  const session = await authorise("edit");
  if (session instanceof NextResponse) return session;

  const body = (await req.json().catch(() => ({}))) as Body;
  const id = Number(body.id);
  if (!Number.isInteger(id) || id <= 0) return reply(400, "Statement id is required.");

  const row = buildRow(body);
  if (typeof row === "string") return reply(400, row);
  const status = statusFields(body, session);
  if (typeof status === "string") return reply(400, status);

  // Both ends must be open: the year it is filed under and the year it moves to.
  const current = await currentOf(id, session);
  if (!current) return reply(404, "That statement no longer exists.");
  if (current.status === "SUBMITTED") return reply(409, SUBMITTED_MSG);
  for (const fy of new Set([current.fy, row.financial_year]))
    if (await isYearLocked(fy)) return reply(409, lockedMsg(fy));
  if (await duplicateOf(row.staff_id, row.financial_year, id)) return reply(409, DUPLICATE);

  try {
    const updated = await db
      .update(incomeTaxStatementT)
      .set({ ...row, ...status, updated_by: session.id, updated_at: new Date() })
      // Re-checked in the write itself, so a submit racing this save can't be overwritten.
      .where(and(reachable(id, session), eq(incomeTaxStatementT.status, "DRAFT")))
      .returning({ id: incomeTaxStatementT.id });
    if (updated.length === 0) return reply(409, SUBMITTED_MSG);
    return reply(200, body.submit === true ? "Income tax statement submitted" : "Draft updated", {
      data: { id },
    });
  } catch (e) {
    console.error("income-tax PUT", e);
    return reply(500, FAILED);
  }
}

/** Soft delete, like every other register in the app. */
export async function DELETE(req: NextRequest) {
  const session = await authorise("delete");
  if (session instanceof NextResponse) return session;

  const id = Number(req.nextUrl.searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return reply(400, "Statement id is required.");

  const current = await currentOf(id, session);
  if (!current) return reply(404, "That statement no longer exists.");
  if (current.status === "SUBMITTED") return reply(409, SUBMITTED_MSG);
  if (await isYearLocked(current.fy)) return reply(409, lockedMsg(current.fy));

  try {
    const updated = await db
      .update(incomeTaxStatementT)
      .set({ display: "N", updated_by: session.id, updated_at: new Date() })
      .where(and(reachable(id, session), eq(incomeTaxStatementT.status, "DRAFT")))
      .returning({ id: incomeTaxStatementT.id });
    if (updated.length === 0) return reply(409, SUBMITTED_MSG);
    return reply(200, "Income tax statement deleted");
  } catch (e) {
    console.error("income-tax DELETE", e);
    return reply(500, "The statement could not be deleted. Please try again.");
  }
}

/**
 * Change status only: `{ id, status: "SUBMITTED", submitted_on: "YYYY-MM-DD" }`
 * submits a draft (needs "edit"); `{ id, status: "DRAFT" }` reopens a
 * submitted statement (needs "approve", like unlocking a year). Neither is
 * allowed in a locked year.
 */
export async function PATCH(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { id?: unknown; status?: unknown; submitted_on?: unknown };
  const id = Number(body.id);
  const to = String(body.status ?? "").toUpperCase();
  if (!Number.isInteger(id) || id <= 0) return reply(400, "Statement id is required.");
  if (to !== "SUBMITTED" && to !== "DRAFT") return reply(400, "Status must be Draft or Submitted.");
  const submit = to === "SUBMITTED";
  const dateError = submit ? submittedDateError(body.submitted_on) : null;
  if (dateError) return reply(400, dateError);

  const session = await authorise(submit ? "edit" : "approve", submit ? "income tax statements" : "submitted statements");
  if (session instanceof NextResponse) return session;

  const current = await currentOf(id, session);
  if (!current) return reply(404, "That statement no longer exists.");
  if (current.status === to)
    return reply(409, submit ? "This statement is already submitted." : "This statement is already a draft.");
  if (await isYearLocked(current.fy)) return reply(409, lockedMsg(current.fy));

  try {
    const updated = await db
      .update(incomeTaxStatementT)
      .set({
        status: to,
        // Reopening clears the date; the next submit records the one chosen then.
        submitted_at: submit ? String(body.submitted_on) : null,
        submitted_by: submit ? session.id : null,
        updated_by: session.id,
        updated_at: new Date(),
      })
      .where(and(reachable(id, session), eq(incomeTaxStatementT.status, current.status)))
      .returning({ id: incomeTaxStatementT.id });
    if (updated.length === 0) return reply(409, "The statement changed meanwhile. Reload and try again.");
    return reply(200, submit ? "Income tax statement submitted" : "Statement reopened as a draft");
  } catch (e) {
    console.error("income-tax PATCH", e);
    return reply(500, "The status could not be changed. Please try again.");
  }
}
