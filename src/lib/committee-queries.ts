import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { attachmentT, committeeMemberT, committeeT, eventT } from "@/db/schema";

/**
 * Server-only committee queries.
 *
 * Kept apart from `committee.ts` because that module is imported by client
 * components for its labels and tints — pulling the `db` client in alongside
 * them drags postgres.js into the browser bundle and the build fails on
 * `Can't resolve 'fs'`.
 */

/** Active committees as dropdown options — used by the event pages. */
export async function getCommitteeOptions() {
  const rows = await db
    .select({ id: committeeT.id, name: committeeT.name, year: committeeT.academic_year })
    .from(committeeT)
    .where(eq(committeeT.display, "Y"))
    .orderBy(asc(committeeT.name));
  return rows.map((r) => ({
    value: String(r.id),
    label: r.year ? `${r.name} (${r.year})` : r.name,
  }));
}

/** Every visible committee with member/file counts, its leads and a few member avatars. */
export function listCommittees() {
  return db
    .select({
      id: committeeT.id,
      name: committeeT.name,
      committee_type: committeeT.committee_type,
      academic_year: committeeT.academic_year,
      order_no: committeeT.order_no,
      order_date: committeeT.order_date,
      // Two one-to-many joins multiply each other's rows, so every aggregate
      // here counts DISTINCT ids — otherwise members would be multiplied by
      // files and vice versa.
      member_count: sql<number>`count(distinct ${committeeMemberT.id})::int`,
      file_count: sql<number>`count(distinct ${attachmentT.id})::int`,
      has_order: sql<boolean>`coalesce(bool_or(${attachmentT.category} = 'ORDER'), false)`,
      // Who leads the committee, surfaced on the list so the owner is visible
      // without opening each one. Convenor and chairman are kept apart: a single
      // min() across both roles would label whichever name sorted first as
      // "Convenor", even when it is the chairman.
      convenor: sql<string | null>`min(${committeeMemberT.member_name}) filter (
        where ${committeeMemberT.member_role} = 'CONVENOR'
      )`,
      chairman: sql<string | null>`min(${committeeMemberT.member_name}) filter (
        where ${committeeMemberT.member_role} = 'CHAIRMAN'
      )`,
      // A handful of members for the card's avatar stack, gathered in the same
      // aggregate rather than a follow-up query per committee.
      member_avatars: sql<{ name: string; role: string }[]>`coalesce(
        (array_agg(
           distinct jsonb_build_object(
             'name', ${committeeMemberT.member_name},
             'role', ${committeeMemberT.member_role}
           )
         ) filter (where ${committeeMemberT.id} is not null)
        )[1:6], '{}'
      )`,
    })
    .from(committeeT)
    .leftJoin(
      committeeMemberT,
      and(
        eq(committeeMemberT.committee_id, committeeT.id),
        eq(committeeMemberT.display, "Y")
      )
    )
    .leftJoin(
      attachmentT,
      and(
        eq(attachmentT.owner_type, "COMMITTEE"),
        eq(attachmentT.owner_id, committeeT.id),
        eq(attachmentT.display, "Y")
      )
    )
    .where(eq(committeeT.display, "Y"))
    .groupBy(committeeT.id)
    .orderBy(desc(committeeT.id));
}

/** One visible committee, its members in order, and its events. `committee` is undefined if missing. */
export async function getCommittee(id: number) {
  const [rows, members, events] = await Promise.all([
    db
      .select()
      .from(committeeT)
      .where(and(eq(committeeT.id, id), eq(committeeT.display, "Y")))
      .limit(1),
    db
      .select()
      .from(committeeMemberT)
      .where(and(eq(committeeMemberT.committee_id, id), eq(committeeMemberT.display, "Y")))
      .orderBy(asc(committeeMemberT.sort_order), asc(committeeMemberT.id)),
    db
      .select({
        id: eventT.id,
        name: eventT.name,
        subtitle: eventT.subtitle,
        start_date: eventT.start_date,
        status: eventT.status,
      })
      .from(eventT)
      .where(and(eq(eventT.committee_id, id), eq(eventT.display, "Y")))
      .orderBy(asc(eventT.id)),
  ]);
  return { committee: rows[0], members, events };
}
