import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { attachmentT, departmentMasterT, fdpT, staffT, subjectMasterT } from "@/db/schema";
import { getStaffOptions } from "@/lib/staff-queries";

/**
 * Server-only option loaders for the FDP form. Kept apart from `fdp.ts`, which
 * client components import for its labels and helpers — pulling the `db`
 * client in alongside them would drag postgres.js into the browser bundle.
 */
export async function getFdpOptions() {
  const [staff, subjects, departments] = await Promise.all([
    getStaffOptions(),
    db
      .select({
        id: subjectMasterT.id,
        subject_code: subjectMasterT.subject_code,
        subject_name: subjectMasterT.subject_name,
        department_id: subjectMasterT.department_id,
      })
      .from(subjectMasterT)
      .where(eq(subjectMasterT.display, "Y"))
      .orderBy(asc(subjectMasterT.subject_name)),
    db
      .select({ id: departmentMasterT.id, name: departmentMasterT.department_name })
      .from(departmentMasterT)
      .where(eq(departmentMasterT.display, "Y"))
      .orderBy(asc(departmentMasterT.department_name)),
  ]);

  return {
    // The label's "Name — Designation" shape is split on save to recover the
    // plain name (STAFF_LABEL_SEP), so keep fdp-form.tsx in step with it.
    staff,
    subjects: subjects.map((s) => ({
      value: String(s.id),
      label: s.subject_code ? `${s.subject_code} — ${s.subject_name}` : s.subject_name,
      department_id: s.department_id ? String(s.department_id) : "",
    })),
    departments: departments.map((d) => ({ value: String(d.id), label: d.name })),
  };
}

/** Every visible FDP record, newest first, with file count and certificate flag. */
export function listFdps() {
  return db
    .select({
      id: fdpT.id,
      title: fdpT.title,
      faculty_name: fdpT.faculty_name,
      staff_name: staffT.staff_name,
      organizer: fdpT.organizer,
      mode: fdpT.mode,
      start_date: fdpT.start_date,
      end_date: fdpT.end_date,
      academic_year: fdpT.academic_year,
      topics: fdpT.topics,
      subject_name: subjectMasterT.subject_name,
      department_name: departmentMasterT.department_name,
      file_count: sql<number>`count(${attachmentT.id})::int`,
      // Surfaced on the card so a missing certificate is obvious at a glance.
      has_certificate: sql<boolean>`coalesce(bool_or(${attachmentT.category} = 'CERTIFICATE'), false)`,
    })
    .from(fdpT)
    .leftJoin(staffT, eq(fdpT.staff_id, staffT.id))
    .leftJoin(subjectMasterT, eq(fdpT.subject_id, subjectMasterT.id))
    .leftJoin(departmentMasterT, eq(fdpT.department_id, departmentMasterT.id))
    .leftJoin(
      attachmentT,
      and(
        eq(attachmentT.owner_type, "FDP"),
        eq(attachmentT.owner_id, fdpT.id),
        eq(attachmentT.display, "Y")
      )
    )
    .where(eq(fdpT.display, "Y"))
    .groupBy(fdpT.id, staffT.staff_name, subjectMasterT.subject_name, departmentMasterT.department_name)
    .orderBy(desc(fdpT.start_date), desc(fdpT.id));
}

/** One visible FDP record with its labels joined in, or undefined. */
export async function getFdp(id: number) {
  const [row] = await db
    .select({
      id: fdpT.id,
      title: fdpT.title,
      faculty_name: fdpT.faculty_name,
      staff_name: staffT.staff_name,
      staff_designation: staffT.designation,
      organizer: fdpT.organizer,
      collaborator: fdpT.collaborator,
      mode: fdpT.mode,
      venue: fdpT.venue,
      start_date: fdpT.start_date,
      end_date: fdpT.end_date,
      academic_year: fdpT.academic_year,
      topics: fdpT.topics,
      remarks: fdpT.remarks,
      subject_name: subjectMasterT.subject_name,
      subject_code: subjectMasterT.subject_code,
      department_name: departmentMasterT.department_name,
    })
    .from(fdpT)
    .leftJoin(staffT, eq(fdpT.staff_id, staffT.id))
    .leftJoin(subjectMasterT, eq(fdpT.subject_id, subjectMasterT.id))
    .leftJoin(departmentMasterT, eq(fdpT.department_id, departmentMasterT.id))
    .where(and(eq(fdpT.id, id), eq(fdpT.display, "Y")))
    .limit(1);
  return row;
}
