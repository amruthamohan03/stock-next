import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getSession } from "@/lib/session";
import { moduleAccess } from "@/lib/mobile-api";
import { contactsFor } from "@/lib/chat";
import { getStockRows } from "@/app/(dashboard)/stock/list";

/**
 * The mobile dashboard in one call: which sections this role may open, the
 * headline counts for each (soft-deleted rows excluded), unread chats, and the
 * latest stock movements. Every count comes back in a single round trip.
 */
export async function GET() {
  const session = await getSession();
  if (!session)
    return NextResponse.json({ success: false, message: "Your session has expired. Please sign in again." }, { status: 401 });

  const access = await moduleAccess(session.roleId);

  const [counts] = (await db.execute(sql`
    SELECT
      (SELECT count(*) FROM item_master_t WHERE display = 'Y')::int        AS items,
      (SELECT count(*) FROM stock_transaction_t WHERE display = 'Y')::int  AS transactions,
      (SELECT count(*) FROM stock_book_t WHERE display = 'Y')::int         AS stock_books,
      (SELECT coalesce(sum(current_balance), 0) FROM stock_book_t WHERE display = 'Y')::int AS units,
      (SELECT count(*) FROM indent_master_t WHERE display = 'Y')::int      AS indents,
      (SELECT count(*) FROM study_material_t WHERE display = 'Y')::int     AS materials,
      (SELECT count(*) FROM committee_t WHERE display = 'Y')::int          AS committees,
      (SELECT count(*) FROM event_t WHERE display = 'Y')::int              AS events,
      (SELECT count(*) FROM fdp_t WHERE display = 'Y')::int                AS fdps,
      (SELECT count(*) FROM staff_t WHERE display = 'Y')::int              AS staff,
      (SELECT count(*) FROM department_master_t WHERE display = 'Y')::int  AS departments
  `)) as unknown as Record<string, number>[];

  const [contacts, recent] = await Promise.all([
    access.chat ? contactsFor(session.id) : Promise.resolve([]),
    access.stock ? getStockRows({ search: "", limit: 5, offset: 0 }).then((r) => r.rows) : Promise.resolve([]),
  ]);

  return NextResponse.json({
    success: true,
    message: "",
    user: session,
    access,
    counts,
    unread: contacts.reduce((n, c) => n + c.unread, 0),
    recent,
  });
}
