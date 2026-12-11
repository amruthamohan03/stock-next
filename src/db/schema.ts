/**
 * Drizzle schema — PostgreSQL port of the MariaDB `stock_db` dump.
 *
 * Conventions:
 *  - Table & column names are kept IDENTICAL to the original MySQL dump so the
 *    real data can be loaded via scripts/mysql-to-pg.mjs without remapping.
 *  - MySQL `enum('Y','N')` -> varchar (values preserved).
 *  - `tinyint(1)` -> integer (0/1 preserved).
 *  - AUTO_INCREMENT PKs -> `generatedByDefaultAsIdentity()` so explicit ids from
 *    the seed load succeed; run scripts/fix-sequences after loading.
 *  - Foreign keys are intentionally omitted (the source used MyISAM without
 *    enforced FKs); relations are resolved at the query/app layer.
 */
import {
  pgTable,
  integer,
  bigint,
  varchar,
  text,
  numeric,
  date,
  timestamp,
  char,
  index,
  uniqueIndex,
  jsonb,
} from "drizzle-orm/pg-core";

const pk = () => integer().primaryKey().generatedByDefaultAsIdentity();
const bigPk = () => bigint({ mode: "number" }).primaryKey().generatedByDefaultAsIdentity();
const createdAt = () => timestamp({ withTimezone: false }).defaultNow();
const updatedAt = () => timestamp({ withTimezone: false }).defaultNow();

/* ------------------------------------------------------------------ auth / rbac */

export const usersT = pgTable("users_t", {
  id: pk(),
  username: varchar({ length: 255 }).notNull(),
  password: varchar({ length: 255 }).notNull(),
  email: varchar({ length: 100 }).notNull(),
  mobile: varchar({ length: 15 }),
  full_name: varchar({ length: 255 }).notNull(),
  role_id: integer().notNull(),
  display: varchar({ length: 1 }).default("Y"),
  created_by: integer(),
  updated_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
  profile_image: varchar({ length: 255 }).default("default.jpg"),
  signature_image: varchar({ length: 150 }),
  location_id: varchar({ length: 100 }),
  dept_id: varchar({ length: 100 }),
});

export const roleMasterT = pgTable("role_master_t", {
  id: pk(),
  role_name: varchar({ length: 100 }).notNull(),
  department_id: integer(),
  office_location_id: integer(),
  parent_role_id: integer(),
  approval_level: integer(),
  department: integer().default(0),
  management: integer().default(0),
  finance: integer().default(0),
  created_at: createdAt(),
  updated_at: updatedAt(),
  created_by: integer(),
  updated_by: integer(),
  display: varchar({ length: 1 }).default("Y"),
  level: numeric({ precision: 10, scale: 2 }),
});

export const menuMasterT = pgTable("menu_master_t", {
  id: pk(),
  menu_id: integer(),
  menu_order: integer().notNull().default(1),
  menu_level: integer(),
  menu_name: varchar({ length: 255 }),
  url: varchar({ length: 255 }),
  text: varchar({ length: 100 }),
  icon: varchar({ length: 100 }).default("  "),
  badge: varchar({ length: 50 }).default("  "),
  created_at: createdAt(),
  updated_at: updatedAt(),
  created_by: integer(),
  updated_by: integer(),
  display: varchar({ length: 1 }).default("Y"),
});

export const roleMenuMappingT = pgTable("role_menu_mapping_t", {
  id: bigPk(),
  role_id: bigint({ mode: "number" }).notNull(),
  menu_id: bigint({ mode: "number" }).notNull(),
  can_view: integer().default(0),
  can_add: integer().default(0),
  can_edit: integer().default(0),
  can_delete: integer().default(0),
  can_approve: integer().default(0),
  created_at: createdAt(),
  updated_at: updatedAt(),
  created_by: bigint({ mode: "number" }),
  updated_by: bigint({ mode: "number" }),
});

export const dashboardCardMasterT = pgTable("dashboard_card_master_t", {
  id: pk(),
  card_key: varchar({ length: 50 }).notNull(),
  card_content_id: varchar({ length: 50 }).notNull(),
  card_title: varchar({ length: 100 }).notNull(),
  card_subtitle: varchar({ length: 100 }),
  card_icon: varchar({ length: 50 }).default("bi-card-text"),
  card_color: varchar({ length: 30 }).default("primary"),
  card_url: varchar({ length: 255 }),
  card_order: integer().default(0),
  card_category: varchar({ length: 50 }).default("general"),
  menu_id: integer().notNull().default(0),
  data_source: varchar({ length: 255 }),
  display: char({ length: 1 }).default("Y"),
  created_at: createdAt(),
  updated_at: updatedAt(),
  created_by: integer(),
  updated_by: integer(),
});

export const roleDashboardCardMappingT = pgTable("role_dashboard_card_mapping_t", {
  id: pk(),
  role_id: integer().notNull(),
  card_id: integer().notNull(),
  menu_id: integer().notNull().default(0),
  is_visible: integer().default(1),
  card_order: integer().default(0),
  created_at: createdAt(),
  updated_at: updatedAt(),
  created_by: integer(),
});

/* ------------------------------------------------------------------ org masters */

export const collegeT = pgTable("college_t", {
  id: pk(),
  college_name: varchar({ length: 255 }).notNull(),
  created_by: integer().notNull(),
  updated_by: integer(),
  display: varchar({ length: 1 }).default("Y"),
  created_at: createdAt(),
  updated_at: updatedAt(),
});

export const departmentMasterT = pgTable("department_master_t", {
  id: pk(),
  college_id: integer().notNull().default(1),
  department_name: varchar({ length: 100 }).notNull(),
  created_at: createdAt(),
  updated_at: updatedAt(),
  created_by: integer(),
  updated_by: integer(),
  display: varchar({ length: 1 }).default("Y"),
});

/* ------------------------------------------------------------------ staff */
// Staff / faculty list — the roster consumed by timetable & duty-list features.
// New to the Next port.
export const staffT = pgTable("staff_t", {
  id: pk(),
  staff_code: varchar({ length: 50 }), // employee / staff ID
  staff_name: varchar({ length: 255 }).notNull(),
  designation: varchar({ length: 150 }), // e.g. Lecturer, Workshop Instructor
  department_id: integer(),
  staff_type: varchar({ length: 20 }).default("TEACHING"), // TEACHING | NON_TEACHING
  staff_category: varchar({ length: 20 }).default("FACULTY"), // FACULTY | LAB_STAFF | OFFICE_STAFF | OTHER
  posting_type: varchar({ length: 20 }).default("PERMANENT"), // PERMANENT | GUEST
  qualification: varchar({ length: 255 }),
  subjects: text(), // subjects/specialization — for timetable & duty allocation
  max_periods_per_week: integer().default(0), // teaching load for the timetable
  email: varchar({ length: 150 }),
  phone: varchar({ length: 20 }),
  gender: varchar({ length: 10 }),
  date_of_joining: date(),
  created_by: integer(),
  updated_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
  display: varchar({ length: 1 }).default("Y"),
});

/* ------------------------------------------------------------- timetable */
// Weekly class timetable. Header + its period/time structure + the day×period
// grid of subject/faculty/batch slots. New to the Next port.
export const timetableT = pgTable("timetable_t", {
  id: pk(),
  title: varchar({ length: 255 }).notNull(),
  department_id: integer(),
  semester: varchar({ length: 20 }),
  scheme: varchar({ length: 40 }),
  academic_year: varchar({ length: 20 }),
  display: varchar({ length: 1 }).default("Y"),
  created_by: integer(),
  updated_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
});

export const timetablePeriodT = pgTable("timetable_period_t", {
  id: pk(),
  timetable_id: integer().notNull(),
  period_no: integer().notNull(), // position in the day (0-based)
  label: varchar({ length: 50 }),
  start_time: varchar({ length: 10 }), // "09:20"
  end_time: varchar({ length: 10 }),
  fri_start_time: varchar({ length: 10 }), // optional Friday-specific time (e.g. later lunch)
  fri_end_time: varchar({ length: 10 }),
  is_break: integer().default(0), // 1 = break/lunch (no classes)
});

export const timetableSlotT = pgTable("timetable_slot_t", {
  id: pk(),
  timetable_id: integer().notNull(),
  day: varchar({ length: 3 }).notNull(), // MON..FRI
  period_no: integer().notNull(),
  subject_id: integer(),
  staff_id: integer(),
  batch: varchar({ length: 50 }),
  display: varchar({ length: 1 }).default("Y"),
});

// Qualification master — academic qualifications a staff can hold.
export const qualificationMasterT = pgTable("qualification_master_t", {
  id: pk(),
  qualification_name: varchar({ length: 150 }).notNull(),
  display: varchar({ length: 1 }).default("Y"),
  created_by: integer(),
  updated_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
});

// Designation master — the roles staff can hold (Lecturer, Lab Assistant, …).
export const designationMasterT = pgTable("designation_master_t", {
  id: pk(),
  designation_name: varchar({ length: 150 }).notNull(),
  staff_type: varchar({ length: 20 }).default("TEACHING"), // TEACHING | NON_TEACHING
  staff_category: varchar({ length: 20 }).default("FACULTY"), // FACULTY | LAB_STAFF | OFFICE_STAFF | OTHER
  display: varchar({ length: 1 }).default("Y"),
  created_by: integer(),
  updated_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
});

// Subject master — subjects/papers taught, consumed by timetable & mappings.
export const subjectMasterT = pgTable("subject_master_t", {
  id: pk(),
  subject_code: varchar({ length: 50 }),
  subject_name: varchar({ length: 255 }).notNull(),
  department_id: integer(),
  semester: varchar({ length: 20 }), // e.g. "S3" / "1"
  scheme: varchar({ length: 40 }), // e.g. "Revision 2021"
  course_category: varchar({ length: 120 }), // e.g. "Programme core course"
  subject_type: varchar({ length: 20 }).default("THEORY"), // THEORY | PRACTICAL
  lecture_hours: integer().default(0), // L (contact hours/week)
  tutorial_hours: integer().default(0), // T
  practical_hours: integer().default(0), // P
  credits: numeric({ precision: 4, scale: 1 }),
  display: varchar({ length: 1 }).default("Y"),
  created_by: integer(),
  updated_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
});

// Subject ↔ Faculty (staff) mapping — which faculty can handle which subject.
export const subjectFacultyT = pgTable("subject_faculty_t", {
  id: pk(),
  subject_id: integer().notNull(),
  staff_id: integer().notNull(),
  created_by: integer(),
  created_at: createdAt(),
});

/* ------------------------------------------------------------------ item masters */

export const itemMasterT = pgTable("item_master_t", {
  id: bigPk(),
  item_name: varchar({ length: 255 }).notNull(),
  item_code: varchar({ length: 50 }),
  group_id: bigint({ mode: "number" }),
  category_id: integer().notNull().default(0),
  created_at: createdAt(),
  updated_at: updatedAt(),
  created_by: integer(),
  updated_by: integer(),
  display: varchar({ length: 1 }).default("Y"),
  tax_not_tax: varchar({ length: 1 }).notNull().default("N"),
});

export const groupItemNameMasterT = pgTable("group_item_name_master_t", {
  id: bigPk(),
  group_name: varchar({ length: 255 }).notNull(),
  group_code: varchar({ length: 50 }),
  created_at: createdAt(),
  updated_at: updatedAt(),
  created_by: integer(),
  updated_by: integer(),
  display: varchar({ length: 1 }).default("Y"),
});

export const itemGroupMasterT = pgTable("item_group_master_t", {
  id: pk(),
  group_name: varchar({ length: 255 }).notNull(),
  description: text(),
  display: varchar({ length: 1 }).default("Y"),
  created_by: integer(),
  updated_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
});

export const itemGroupT = pgTable("item_group_t", {
  id: pk(),
  group_name: varchar({ length: 150 }).notNull(),
  group_code: varchar({ length: 50 }),
  description: text(),
  display: varchar({ length: 1 }).default("Y"),
  created_by: integer().notNull(),
  updated_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
});

export const quotationCategoriesT = pgTable("quotation_categories_t", {
  id: pk(),
  category_name: varchar({ length: 100 }).notNull(),
  category_header: varchar({ length: 255 }).notNull(),
  display_order: integer().notNull().default(0),
  display: varchar({ length: 1 }).default("Y"),
  created_at: createdAt(),
  updated_at: updatedAt(),
  created_by: integer(),
  updated_by: integer(),
});

export const makeT = pgTable("make_t", {
  id: pk(),
  make_name: varchar({ length: 255 }).notNull(),
  created_by: integer().notNull(),
  updated_by: integer(),
  display: varchar({ length: 1 }).default("Y"),
  created_at: createdAt(),
  updated_at: updatedAt(),
});

export const modelT = pgTable("model_t", {
  id: pk(),
  make_id: integer().notNull(),
  model_name: varchar({ length: 255 }).notNull(),
  created_by: integer().notNull(),
  updated_by: integer(),
  display: varchar({ length: 1 }).default("Y"),
  created_at: createdAt(),
  updated_at: updatedAt(),
});

export const serviceProvidersT = pgTable("service_providers_t", {
  id: pk(),
  provider_name: varchar({ length: 255 }).notNull(),
  type: varchar({ length: 10 }).notNull(),
  phone_no: varchar({ length: 20 }).notNull(),
  email: varchar({ length: 255 }).notNull(),
  gst_no: varchar({ length: 15 }),
  address: text().notNull(),
  created_by: integer().notNull(),
  updated_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
  display: varchar({ length: 1 }).default("Y"),
});

export const issuedToMasterT = pgTable("issued_to_master_t", {
  id: pk(),
  location_code: varchar({ length: 50 }).notNull(),
  location_name: varchar({ length: 255 }).notNull(),
  description: text(),
  contact_person: varchar({ length: 100 }),
  phone: varchar({ length: 20 }),
  display: varchar({ length: 1 }).default("Y"),
  created_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
});

export const statusMasterT = pgTable("status_master_t", {
  id: pk(),
  status_name: varchar({ length: 100 }).notNull(),
  created_at: createdAt(),
  created_by: integer(),
  updated_at: timestamp({ withTimezone: false }),
  updated_by: integer(),
});

export const languageTranslationT = pgTable("language_translation_t", {
  id: bigPk(),
  label: varchar({ length: 255 }).notNull(),
  english: text(),
  french: text(),
  module_id: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
  created_by: integer(),
  updated_by: integer(),
  display: varchar({ length: 1 }).default("Y"),
});

/* ------------------------------------------------------------------ daybook */

export const daybookItemTypeT = pgTable("daybook_item_type_t", {
  id: pk(),
  name: varchar({ length: 100 }).notNull(),
  display: varchar({ length: 1 }).notNull().default("Y"),
  created_at: createdAt(),
});

export const daybookItemCategoryT = pgTable("daybook_item_category_t", {
  id: pk(),
  name: varchar({ length: 150 }).notNull(),
  item_type_id: integer().notNull(),
  display: varchar({ length: 1 }).notNull().default("Y"),
  created_at: createdAt(),
});

export const daybookUnitT = pgTable("daybook_unit_t", {
  id: pk(),
  name: varchar({ length: 50 }).notNull(),
  display: varchar({ length: 1 }).notNull().default("Y"),
});

export const daybookMasterT = pgTable("daybook_master_t", {
  id: pk(),
  page_no: varchar({ length: 20 }).notNull(),
  stockbook_type_id: integer().notNull(),
  institution_id: integer(),
  department_id: integer(),
  class: varchar({ length: 100 }),
  unit_label: varchar({ length: 100 }),
  receipt_order_no: varchar({ length: 100 }),
  document_date: date().notNull(),
  service_provider_id: integer().notNull(),
  invoice_ref: varchar({ length: 150 }),
  invoice_date: date(),
  indent_no: varchar({ length: 100 }),
  indent_date: date(),
  issued_to: varchar({ length: 150 }),
  cr_voucher_ref: varchar({ length: 100 }),
  verifier_id: integer(),
  remarks: text(),
  status: varchar({ length: 20 }).notNull().default("ACTIVE"),
  created_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
  issued_to_id: integer(),
  display: varchar({ length: 1 }).default("Y"),
});

export const daybookItemT = pgTable("daybook_item_t", {
  id: pk(),
  daybook_id: integer().notNull(),
  sl_no: integer().notNull().default(1),
  transaction_type: varchar({ length: 10 }).notNull().default("RECEIPT"),
  item_id: integer().notNull(),
  item_description: varchar({ length: 300 }).notNull(),
  item_type_id: integer(),
  item_category_id: integer(),
  unit_id: integer(),
  issued_to_id: integer(),
  receipt_qty_number: numeric({ precision: 12, scale: 3 }).default("0"),
  receipt_qty_weight: numeric({ precision: 12, scale: 3 }).default("0"),
  issue_qty_number: numeric({ precision: 12, scale: 3 }).default("0"),
  issue_qty_weight: numeric({ precision: 12, scale: 3 }).default("0"),
  balance_qty_number: numeric({ precision: 12, scale: 3 }).default("0"),
  balance_qty_weight: numeric({ precision: 12, scale: 3 }).default("0"),
  receipt_rate: numeric({ precision: 12, scale: 2 }).default("0"),
  receipt_amount_rs: numeric({ precision: 12, scale: 2 }).default("0"),
  receipt_amount_ps: numeric({ precision: 6, scale: 2 }).default("0"),
  issue_rate: numeric({ precision: 12, scale: 2 }).default("0"),
  issue_amount_rs: numeric({ precision: 12, scale: 2 }).default("0"),
  issue_amount_ps: numeric({ precision: 6, scale: 2 }).default("0"),
  balance_rate: numeric({ precision: 12, scale: 2 }).default("0"),
  balance_amount_rs: numeric({ precision: 12, scale: 2 }).default("0"),
  balance_amount_ps: numeric({ precision: 6, scale: 2 }).default("0"),
  value_verifier: varchar({ length: 50 }),
  indent_no: varchar({ length: 100 }),
  indent_date: date(),
  created_at: createdAt(),
  updated_at: updatedAt(),
  display: varchar({ length: 1 }).default("Y"),
});

/* ------------------------------------------------------------------ indent */

// The physical indent books kept in the store. An indent's `book_no` points at
// one of these, so the register a demand was written in is a named record
// rather than a bare number typed on the form.
//
// `item_type_ids` holds the daybook_item_type_t ids a book covers, comma
// separated — a book is usually opened for one kind of article (consumable,
// dead stock, perishable) but some cover several, and the UI offers them as a
// multi-select. A join table would need its own route for what is one short
// list per row; the CSV keeps this inside the generic masters route.
export const indentBookT = pgTable("indent_book_t", {
  id: pk(),
  book_name: varchar({ length: 150 }).notNull(),
  book_no: integer(),
  volume: integer().default(1),
  department_id: integer(),
  item_type_ids: varchar({ length: 100 }),
  academic_year: varchar({ length: 20 }),
  total_pages: integer(),
  description: text(),
  created_by: integer(),
  updated_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
  display: varchar({ length: 1 }).default("Y"),
});

export const indentMasterT = pgTable("indent_master_t", {
  id: pk(),
  department_id: integer().notNull().default(1),
  institution_id: integer().notNull().default(1),
  book_no: integer().notNull(),
  indent_no: varchar({ length: 50 }).notNull(),
  indent_date: date().notNull(),
  purpose: text(),
  item_type: varchar({ length: 1 }).default("N"),
  created_by: integer().notNull(),
  verified_by: integer(),
  passed_by: integer(),
  issued_by: integer(),
  received_by: integer(),
  status: varchar({ length: 20 }).default("CREATED"),
  // 'Y' when the items on this indent are deliberately not written into the
  // stock register (e.g. consumables issued straight out).
  no_stock_entry: varchar({ length: 1 }).default("N"),
  bill_path: varchar({ length: 255 }), // stored filename of the uploaded bill (image/pdf)
  bill_name: varchar({ length: 255 }), // original filename
  bill_type: varchar({ length: 100 }), // MIME type
  created_at: createdAt(),
  updated_at: updatedAt(),
  display: varchar({ length: 1 }).default("Y"),
});

export const indentItemT = pgTable("indent_item_t", {
  id: pk(),
  indent_id: integer().notNull(),
  sl_no: integer().notNull(),
  item_id: integer().notNull(),
  group_id: integer(),
  make_id: integer(),
  model_id: integer(),
  item_description: varchar({ length: 1000 }),
  item_purpose: varchar({ length: 255 }),
  qty_intended: integer().notNull(),
  qty_passed: integer().default(0),
  qty_issued: integer().default(0),
  remarks: varchar({ length: 255 }),
  // The register itself (stock_book_master_t); page/volume stay as written.
  stock_book_master_id: integer(),
  stock_book_page_no: integer(),
  stock_book_volume: integer(),
  day_book_page_no: integer(),
  day_book_volume: integer(),
  display: varchar({ length: 1 }).default("Y"),
  status_id: integer().notNull().default(1),
  created_at: createdAt(),
});

/* ---------------------------------------------------------- K.F.C. Form 13 */
// Annual stock/indent planning register (K.F.C. Form 13). New to the Next port
// (no MySQL source table) — one form (header) holds many article rows.
export const kfcForm13T = pgTable("kfc_form_13_t", {
  id: pk(),
  title: varchar({ length: 255 }).notNull(),
  form_date: date(),
  department_id: integer(),
  signed_by: integer(), // signatory user (may differ from created_by)
  signatory_name: varchar({ length: 150 }),
  signatory_designation: varchar({ length: 150 }),
  created_by: integer(),
  updated_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
  display: varchar({ length: 1 }).default("Y"),
});

export const kfcForm13ItemT = pgTable("kfc_form_13_item_t", {
  id: pk(),
  form_id: integer().notNull(),
  sl_no: integer().notNull(),
  item_id: integer(), // col 2 source (item_master), nullable for free-text articles
  article: text(), // col 2 — full description/specification (expandable)
  stock_on_hand: integer().default(0), // col 3 — auto-filled from item stock
  purchase_year: integer().default(0), // col 4
  qty_required: integer().default(0), // col 5
  rate_unit: integer().default(0), // col 6 — Unit rate
  rate_amount: integer().default(0), // col 7 — Amount (qty × unit)
  supplier: varchar({ length: 255 }), // col 8
  purpose: text(), // col 9
  delivery_place: varchar({ length: 255 }), // col 10
  classification_no: varchar({ length: 100 }), // col 11
  remarks: varchar({ length: 500 }), // col 12
  display: varchar({ length: 1 }).default("Y"),
  created_at: createdAt(),
});

/* ------------------------------------------------------------- kfc form 21 */
// K.F.C. Form 21 — Survey Report of Stores (write-off of unserviceable articles).
// New to the Next port. Header + article rows, mirroring the Form 13 shape.
export const kfcForm21T = pgTable("kfc_form_21_t", {
  id: pk(),
  title: varchar({ length: 255 }).notNull(),
  form_date: date(),
  department_id: integer(),
  signed_by: integer(), // "Officer in charge" (may differ from created_by)
  signatory_name: varchar({ length: 150 }),
  signatory_designation: varchar({ length: 150 }),
  created_by: integer(),
  updated_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
  display: varchar({ length: 1 }).default("Y"),
});

export const kfcForm21ItemT = pgTable("kfc_form_21_item_t", {
  id: pk(),
  form_id: integer().notNull(),
  sl_no: integer().notNull(),
  item_id: integer(), // col 2 source (item_master), nullable for free-text articles
  quantity: integer().default(0), // col 1 — Number or Quantity
  description: text(), // col 2 — Description of articles
  book_rate: numeric({ precision: 12, scale: 2 }).default("0"), // col 3 — Value on the books: Rate
  book_amount: numeric({ precision: 12, scale: 2 }).default("0"), // col 4 — Value on the books: Amount
  assessed_value: numeric({ precision: 12, scale: 2 }).default("0"), // col 5 — Assessed value
  date_of_receipt: date(), // col 6 — Date of receipt
  cause_remarks: text(), // col 7 — cause of becoming unserviceable
  authority_remarks: text(), // col 8 — remarks/orders of competent authority
  display: varchar({ length: 1 }).default("Y"),
  created_at: createdAt(),
});

/* ---------------------------------------------------------------- documents */
// Composed print documents (submission / justification / essentiality / custom).
// New to the Next port — stores the rich-text body + signatory block.
export const documentT = pgTable("document_t", {
  id: pk(),
  title: varchar({ length: 255 }).notNull(),
  doc_type: varchar({ length: 30 }).default("custom"),
  body: text(), // rich-text HTML
  place: varchar({ length: 150 }),
  doc_date: date(),
  submitted_name: varchar({ length: 150 }), // signatory name (shown on print)
  designation: varchar({ length: 150 }),
  department: varchar({ length: 255 }),
  institution: varchar({ length: 255 }),
  signed_by: integer(), // signatory user (may differ from created_by)
  // Workflow state: DRAFT -> VERIFIED -> SUBMITTED. SUBMITTED is the final,
  // locked state — see src/lib/document-status.ts for the transition rules.
  status: varchar({ length: 20 }).default("DRAFT"),
  attachment_path: varchar({ length: 255 }), // stored filename of the uploaded doc (image/pdf)
  attachment_name: varchar({ length: 255 }), // original filename
  attachment_type: varchar({ length: 100 }), // MIME type
  created_by: integer(),
  updated_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
  display: varchar({ length: 1 }).default("Y"),
});

// Dated remarks against a document — an append-only trail, one row per remark,
// soft-deleted like the masters.
export const documentRemarkT = pgTable("document_remark_t", {
  id: pk(),
  document_id: integer().notNull(),
  remark_date: date(),
  remark: text().notNull(),
  created_by: integer(),
  created_at: createdAt(),
  display: varchar({ length: 1 }).default("Y"),
});

/* ------------------------------------------------------- committees & events */
// Institution committees (arts, sports, anti-ragging …) and the events they run.
// Modelled on the college's own paperwork: an appointment order names the
// committee's advisers; the committee runs a festival; the festival has items
// split on-stage/off-stage; each item has a duty list (coordinators + judges),
// a participant register (chest numbers), and a judged score card.
// New to the Next port — no MySQL source tables.

export const committeeT = pgTable("committee_t", {
  id: pk(),
  name: varchar({ length: 150 }).notNull(), // "College Arts Committee"
  committee_type: varchar({ length: 30 }).default("ARTS"),
  academic_year: varchar({ length: 20 }), // "2025-26"
  description: text(),
  // The appointment order (ഉത്തരവ്) that constituted the committee.
  order_no: varchar({ length: 100 }),
  order_date: date(),
  created_by: integer(),
  updated_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
  display: varchar({ length: 1 }).default("Y"),
});

// Members named in the appointment order. `staff_id` links to staff_t when the
// member is on the staff register; `member_name` is always stored so the order
// still reads correctly if the staff row is later edited.
export const committeeMemberT = pgTable("committee_member_t", {
  id: pk(),
  committee_id: integer().notNull(),
  staff_id: integer(),
  member_name: varchar({ length: 150 }).notNull(),
  designation: varchar({ length: 150 }),
  // ADVISER | CHAIRMAN | SECRETARY | CONVENOR | MEMBER | STUDENT
  member_role: varchar({ length: 30 }).default("MEMBER"),
  sort_order: integer().default(0),
  display: varchar({ length: 1 }).default("Y"),
  created_at: createdAt(),
});

// A festival / event run by a committee, e.g. "MASTHI 2K26".
export const eventT = pgTable("event_t", {
  id: pk(),
  committee_id: integer(),
  name: varchar({ length: 150 }).notNull(), // "MASTHI 2K26"
  subtitle: varchar({ length: 200 }), // "Arts Festival 2026"
  academic_year: varchar({ length: 20 }),
  start_date: date(),
  end_date: date(),
  venue: varchar({ length: 255 }),
  // Printed under the signature block on every sheet.
  adviser_name: varchar({ length: 150 }),
  principal_name: varchar({ length: 150 }),
  // OPEN while scores are being entered; FINALISED locks them and fixes places.
  status: varchar({ length: 20 }).default("OPEN"),
  created_by: integer(),
  updated_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
  display: varchar({ length: 1 }).default("Y"),
});

// One competition item within an event.
export const eventItemT = pgTable("event_item_t", {
  id: pk(),
  event_id: integer().notNull(),
  name: varchar({ length: 150 }).notNull(), // "Cartoon", "Light Music (Songs)"
  category: varchar({ length: 20 }).default("ON_STAGE"), // ON_STAGE | OFF_STAGE
  item_type: varchar({ length: 20 }).default("SINGLE"), // SINGLE | GROUP
  stage: varchar({ length: 100 }), // "Stage 1 (CCF Lab)" — groups the duty list
  venue: varchar({ length: 150 }),
  scheduled_date: date(),
  // Free text to match the printed duty list exactly ("9:30 am", "1PM -2PM").
  scheduled_time: varchar({ length: 40 }),
  topic: varchar({ length: 255 }), // "Topic: Future World"
  sort_order: integer().default(0),
  display: varchar({ length: 1 }).default("Y"),
  created_at: createdAt(),
});

// Duty allocation — the coordinators and judges printed on the duty list.
export const eventDutyT = pgTable("event_duty_t", {
  id: pk(),
  item_id: integer().notNull(),
  staff_id: integer(),
  person_name: varchar({ length: 150 }).notNull(),
  duty_role: varchar({ length: 20 }).default("JUDGE"), // COORDINATOR | JUDGE
  sort_order: integer().default(0),
  display: varchar({ length: 1 }).default("Y"),
  created_at: createdAt(),
});

// The participant register and score card for an item — one row per entrant.
// Scores live here rather than in a child table because the printed score card
// is exactly one row per chest number (Judge 1/2/3 → Average → Grade → Place).
export const eventParticipantT = pgTable("event_participant_t", {
  id: pk(),
  item_id: integer().notNull(),
  chest_no: varchar({ length: 20 }),
  participant_name: varchar({ length: 150 }).notNull(),
  class_name: varchar({ length: 50 }), // "S6 CT"
  phone: varchar({ length: 20 }),
  // Captured for the inter-poly register, which asks for the parent's details.
  parent_name: varchar({ length: 150 }),
  parent_phone: varchar({ length: 20 }),
  judge1_score: numeric({ precision: 6, scale: 2 }),
  judge2_score: numeric({ precision: 6, scale: 2 }),
  judge3_score: numeric({ precision: 6, scale: 2 }),
  average_score: numeric({ precision: 6, scale: 2 }),
  grade: varchar({ length: 10 }), // A / B / C
  place: integer(), // 1, 2, 3 — null when unplaced
  remarks: varchar({ length: 255 }),
  sort_order: integer().default(0),
  display: varchar({ length: 1 }).default("Y"),
  created_at: createdAt(),
});

// Files attached to a committee or an event — appointment orders, meeting
// minutes, inter-poly paperwork and event photos all live here, so there is one
// upload route and one UI panel instead of a bespoke uploader per feature.
// Stored outside /public and streamed through the API, like document attachments.
export const attachmentT = pgTable("attachment_t", {
  id: pk(),
  owner_type: varchar({ length: 20 }).notNull(), // COMMITTEE | EVENT
  owner_id: integer().notNull(),
  // ORDER | MINUTES | PHOTO | INTERPOLY | REPORT | OTHER
  category: varchar({ length: 30 }).default("OTHER"),
  title: varchar({ length: 255 }),
  file_path: varchar({ length: 255 }).notNull(), // stored filename
  file_name: varchar({ length: 255 }), // original filename
  file_type: varchar({ length: 100 }), // sniffed MIME type
  file_size: integer(), // bytes
  uploaded_by: integer(),
  created_at: createdAt(),
  display: varchar({ length: 1 }).default("Y"),
}, (t) => [
  // Every read is "files of this owner" — chat runs it per message on each poll.
  index("attachment_owner_idx").on(t.owner_type, t.owner_id),
]);

/* ------------------------------------------------------- study materials */
// Teaching material published against a subject — lab manuals, notes, previous
// question papers and so on. The files themselves live in attachment_t with
// owner_type 'MATERIAL', so this row carries only the description of what the
// material is. New to the Next port.
export const studyMaterialT = pgTable("study_material_t", {
  id: pk(),
  title: varchar({ length: 255 }).notNull(),
  // LAB_MANUAL | NOTES | QUESTION_PAPER | SYLLABUS | ASSIGNMENT | REFERENCE | OTHER
  material_type: varchar({ length: 30 }).default("NOTES"),
  subject_id: integer(),
  department_id: integer(),
  semester: varchar({ length: 20 }), // "S3" — copied from the subject, editable
  scheme: varchar({ length: 40 }), // e.g. "Revision 2021"
  academic_year: varchar({ length: 20 }),
  exam_session: varchar({ length: 40 }), // "April 2025" — for question papers
  module_no: varchar({ length: 20 }), // "Module 3" — for notes
  description: text(),
  uploaded_by: integer(), // staff_t — who prepared it
  created_by: integer(),
  updated_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
  display: varchar({ length: 1 }).default("Y"),
});

/* ------------------------------------------------- faculty development */
// Faculty Development Programmes attended by staff — the register the college
// keeps for accreditation. Certificates and schedules are attached through
// attachment_t with owner_type 'FDP'. New to the Next port.
export const fdpT = pgTable("fdp_t", {
  id: pk(),
  title: varchar({ length: 255 }).notNull(), // "Foundational IT Skills & Generative AI"
  staff_id: integer(), // the attendee, from staff_t
  // Stored alongside staff_id so the register still reads correctly if the
  // staff row is later edited, and so an outside attendee can be recorded.
  faculty_name: varchar({ length: 150 }),
  organizer: varchar({ length: 255 }), // "SITTTR, Kalamassery"
  collaborator: varchar({ length: 255 }), // "in association with …"
  mode: varchar({ length: 20 }).default("ONLINE"), // ONLINE | OFFLINE | HYBRID
  venue: varchar({ length: 255 }),
  start_date: date(),
  end_date: date(),
  academic_year: varchar({ length: 20 }),
  subject_id: integer(),
  department_id: integer(),
  topics: text(), // topics covered
  remarks: text(),
  created_by: integer(),
  updated_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
  display: varchar({ length: 1 }).default("Y"),
});

/* ----------------------------------------------- anticipatory income tax */
// One employee's anticipatory income tax statement for a financial year. The
// month-wise salary and every deduction live in `data` (shape: TaxData in
// src/lib/income-tax.ts); the summary columns are recomputed from it on every
// save so the list can sort and total without parsing JSON. Salary slips and
// proofs are attachment_t rows (owner_type INCOME_TAX). New to the Next port.
export const incomeTaxStatementT = pgTable(
  "income_tax_statement_t",
  {
    id: pk(),
    financial_year: varchar({ length: 10 }).notNull(), // "2026-27"
    staff_id: integer(), // staff_t, when the employee is on the register
    // Stored alongside staff_id so the statement still prints correctly if the
    // staff row is later edited.
    employee_name: varchar({ length: 150 }).notNull(),
    designation: varchar({ length: 150 }),
    pan: varchar({ length: 10 }),
    pen: varchar({ length: 20 }), // Permanent Employee Number (SPARK)
    father_name: varchar({ length: 150 }),
    office: varchar({ length: 255 }),
    category: varchar({ length: 20 }).default("GENERAL"), // GENERAL | SENIOR | SUPER_SENIOR
    regime: varchar({ length: 3 }).default("NEW"), // NEW | OLD
    data: jsonb().notNull(),
    gross_income: numeric({ precision: 14, scale: 2 }).default("0"),
    taxable_income: numeric({ precision: 14, scale: 2 }).default("0"),
    total_tax: numeric({ precision: 14, scale: 2 }).default("0"),
    tax_paid: numeric({ precision: 14, scale: 2 }).default("0"),
    balance_tax: numeric({ precision: 14, scale: 2 }).default("0"),
    // DRAFT while it is being worked on; SUBMITTED freezes it (see
    // TAX_STATUSES in src/lib/income-tax.ts). Reopening needs "approve".
    status: varchar({ length: 20 }).notNull().default("DRAFT"),
    // The date it was submitted on — chosen by the user, today by default.
    submitted_at: date({ mode: "string" }),
    submitted_by: integer(),
    created_by: integer(),
    updated_by: integer(),
    created_at: createdAt(),
    updated_at: updatedAt(),
    display: varchar({ length: 1 }).default("Y"),
  },
  (t) => [index("income_tax_statement_fy_idx").on(t.financial_year, t.staff_id)]
);

// Lock state per financial year. The years themselves (and their rates) are in
// RULES in src/lib/income-tax.ts; a year with no row here falls back to
// lockedByDefault(). A locked year's statements cannot be added, edited or
// deleted.
export const incomeTaxYearT = pgTable("income_tax_year_t", {
  financial_year: varchar({ length: 10 }).primaryKey(),
  locked: integer().notNull().default(1), // 1 = locked, 0 = open
  updated_by: integer(),
  updated_at: updatedAt(),
});

/* ----------------------------------------------------- application settings */
// Branding and palette shown across the app. Exactly one row (id = 1) — the
// loader creates it on first read, so the app works before anyone visits the
// settings page. Logo and favicon are attachment_t rows (owner_type SETTINGS).
export const applicationSettingsMasterT = pgTable("application_settings_master_t", {
  id: pk(),
  project_name: varchar({ length: 100 }).notNull().default("Stock"),
  tab_title: varchar({ length: 100 }).notNull().default("Stock Management"),
  tagline: varchar({ length: 150 }).default("Inventory System"),
  // "{year}" is replaced with the current year when rendered.
  footer_text: varchar({ length: 255 }).default(
    "© {year} GPTCN Admin · All rights reserved."
  ),
  footer_credit: varchar({ length: 255 }).default(
    "Designed by Department of Computer Engineering"
  ),
  // Printed on generated sheets (duty lists, certificates) — one line each.
  letterhead: text(),
  accent_color: varchar({ length: 20 }).default("#818cf8"),
  accent_fg_color: varchar({ length: 20 }).default("#c7d2fe"),
  sidebar_bg: varchar({ length: 20 }),
  sidebar_text: varchar({ length: 20 }),
  updated_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
});

/* ------------------------------------------------------------------ stock */

export const stockbookTypeT = pgTable("stockbook_type_t", {
  id: pk(),
  name: varchar({ length: 100 }).notNull(),
  code: varchar({ length: 20 }).notNull(),
  display: varchar({ length: 1 }).notNull().default("Y"),
  created_at: createdAt(),
});

// The physical stock registers. Distinct from stock_book_t below, which is the
// per-item/location balance ledger: this is the bound book itself, the one
// indent_item_t.stock_book_volume and stock_book_page_no refer to.
// `stockbook_type_id` is the register type (Main Stock, Equipment, …) already
// held in stockbook_type_t; `item_type_ids` is a CSV like indent_book_t's.
export const stockBookMasterT = pgTable("stock_book_master_t", {
  id: pk(),
  book_name: varchar({ length: 150 }).notNull(),
  book_no: integer(),
  volume: integer().default(1),
  stockbook_type_id: integer(),
  department_id: integer(),
  item_type_ids: varchar({ length: 100 }),
  academic_year: varchar({ length: 20 }),
  total_pages: integer(),
  description: text(),
  created_by: integer(),
  updated_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
  display: varchar({ length: 1 }).default("Y"),
});

export const stockBookT = pgTable("stock_book_t", {
  id: pk(),
  item_id: integer().notNull(),
  location: varchar({ length: 100 }).notNull(),
  location_id: integer().notNull().default(1),
  opening_balance: integer().default(0),
  current_balance: integer().default(0),
  created_by: integer(),
  updated_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
  display: varchar({ length: 1 }).default("Y"),
  serial_tracking_enabled: varchar({ length: 1 }).default("N"),
});

/**
 * One row per Google Sheet "Inbox" row the sync worker has applied
 * (scripts/sheet-sync.ts). The unique uuid makes applying idempotent: if the
 * worker crashes after writing to Postgres but before marking the Sheet row
 * APPLIED, the next run finds the uuid here and only re-sends the result.
 */
export const sheetSyncLogT = pgTable(
  "sheet_sync_log_t",
  {
    id: pk(),
    row_uuid: varchar({ length: 64 }).notNull(),
    user_id: integer().notNull(),
    stock_transaction_id: integer().notNull(),
    created_at: createdAt(),
  },
  (t) => [uniqueIndex("sheet_sync_log_uuid_idx").on(t.row_uuid)]
);

export const stockEntryBatchT = pgTable("stock_entry_batch_t", {
  id: pk(),
  batch_code: varchar({ length: 100 }).notNull(),
  entry_type: varchar({ length: 20 }).notNull(),
  batch_status: varchar({ length: 20 }).default("DRAFT"),
  item_count: integer().default(0),
  total_quantity: integer().default(0),
  batch_date: date().notNull(),
  notes: text(),
  created_by: integer().notNull(),
  verified_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
});

export const stockTransactionT = pgTable("stock_transaction_t", {
  id: pk(),
  institution_id: integer().notNull().default(1),
  department_id: integer().notNull().default(1),
  stock_book_id: integer().notNull(),
  // Which physical register the entry was written into (stock_book_master_t).
  // Separate from stock_book_id above, which is the per-item/location balance
  // ledger the running totals are computed from. Nullable: entries made before
  // the register master existed have none.
  stock_book_master_id: integer(),
  // The page of that register the entry is written on, as in the paper book.
  stock_book_page_no: integer(),
  // 'Y' when the entry is recorded with no indent behind it (direct purchase,
  // donation, opening balance).
  no_indent_entry: varchar({ length: 1 }).default("N"),
  transaction_date: date().notNull(),
  transaction_type: varchar({ length: 20 }).notNull(),
  stock_entry_type: varchar({ length: 20 }).default("INDENT_BASED"),
  item_type: varchar({ length: 20 }).default("CONSUMABLE"),
  item_category: varchar({ length: 100 }),
  book_volume: integer().default(1),
  voucher_no: varchar({ length: 50 }),
  voucher_date: date(),
  indent_id: integer(),
  indent_item_id: integer(),
  group_item_id: integer(),
  transfer_item_id: bigint({ mode: "number" }),
  received_from: varchar({ length: 200 }), // legacy free text from the import
  // Where the stock came from when it was moved in rather than bought:
  // DEPARTMENT | LOCATION | STOCK, with the matching id below. Kept apart from
  // received_from so the imported text is never overwritten.
  source_type: varchar({ length: 20 }),
  transferred_from_department_id: integer(),
  issued_to: varchar({ length: 200 }),
  issued_to_location_id: integer(),
  transferred_from_location_id: integer(),
  receipt_qty: integer().default(0),
  issue_qty: integer().default(0),
  balance_qty: integer().notNull(),
  brought_forward: integer().default(0),
  carried_over: integer().default(0),
  item_status: varchar({ length: 20 }).default("WORKING"),
  make: varchar({ length: 100 }),
  model: varchar({ length: 100 }),
  description: text(),
  serial_no: varchar({ length: 100 }),
  receiver_initial: varchar({ length: 100 }),
  remarks: text(),
  batch_code: varchar({ length: 200 }),
  verification_status: varchar({ length: 20 }).default("PENDING"),
  verified_by: integer(),
  verified_at: timestamp({ withTimezone: false }),
  created_by: integer(),
  updated_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
  display: varchar({ length: 1 }).default("Y"),
});

export const stockEntryLogT = pgTable("stock_entry_log_t", {
  id: pk(),
  stock_transaction_id: integer().notNull(),
  action: varchar({ length: 50 }).notNull(),
  old_values: text(),
  new_values: text(),
  action_by: integer().notNull(),
  action_reason: text(),
  created_at: createdAt(),
  display: varchar({ length: 1 }).notNull().default("Y"),
});

/**
 * One row per physical unit received with a serial number
 * (src/lib/stock-serials.ts). `issued_to_location_id` is where that unit is
 * now — it starts at its stock book's location and is moved unit by unit
 * (web entry form, or the phone's Serial numbers screen).
 */
export const stockSerialTrackingT = pgTable("stock_serial_tracking_t", {
  id: pk(),
  stock_transaction_id: integer().notNull(),
  stock_book_id: integer().notNull(),
  serial_no: varchar({ length: 100 }).notNull(),
  item_status: varchar({ length: 20 }).default("WORKING"),
  issued_to_location_id: integer(),
  issued_date: date(),
  issue_remarks: text(),
  created_by: integer(),
  updated_by: integer(),
  created_at: createdAt(),
  updated_at: updatedAt(),
  display: varchar({ length: 1 }).notNull().default("Y"),
});

export const stockTransferDetailT = pgTable("stock_transfer_detail_t", {
  id: pk(),
  stock_transaction_id: integer().notNull(),
  source_location_id: integer().notNull(),
  destination_location_id: integer().notNull(),
  quantity_transferred: integer().notNull(),
  condition_status: varchar({ length: 50 }).default("GOOD"),
  transfer_reason: text(),
  created_at: createdAt(),
  display: varchar({ length: 1 }).notNull().default("Y"),
});

// A record of an indent line or stock entry being re-entered in a different
// stock register (stock_book_master_t). New to the Next port. Moving the whole
// quantity repoints the line itself; moving part of it splits the line and
// `new_record_id` is the split-off copy that now sits in the target book.
export const stockBookMoveT = pgTable("stock_book_move_t", {
  id: pk(),
  source_type: varchar({ length: 10 }).notNull(), // INDENT | STOCK
  // MOVE: re-entered in to_stock_book_master_id. REMOVE: taken out of its
  // register altogether, so the target book and page are null.
  action: varchar({ length: 10 }).notNull().default("MOVE"),
  // The indent the line came from; null for a stock entry with no indent.
  indent_id: integer(),
  // indent_item_t.id for INDENT, stock_transaction_t.id for STOCK.
  source_record_id: integer().notNull(),
  new_record_id: integer(),
  item_id: integer().notNull(),
  qty_moved: integer().notNull(),
  from_stock_book_master_id: integer(),
  from_page_no: integer(),
  to_stock_book_master_id: integer(),
  to_page_no: integer(),
  // Set when indent items were moved to another indent (in another indent
  // book) instead of another stock register; `created_indent` = 'Y' when that
  // indent was created by the move, so undoing it can tidy the empty indent.
  to_indent_id: integer(),
  created_indent: varchar({ length: 1 }).notNull().default("N"),
  moved_date: date().notNull(),
  moved_by: integer().notNull(),
  remarks: varchar({ length: 255 }),
  created_by: integer(),
  created_at: createdAt(),
  display: varchar({ length: 1 }).default("Y"),
});

/* ------------------------------------------------------------------ chat */
// One-to-one chat between users. New to the Next port. Who may chat is set by
// role on the "Chat" menu entry (view = use, add = send, delete = delete own).
export const chatMessageT = pgTable(
  "chat_message_t",
  {
    id: pk(),
    sender_id: integer().notNull(),
    recipient_id: integer().notNull(),
    body: text().notNull(),
    created_at: createdAt(),
    // Set when the recipient opens the conversation.
    read_at: timestamp({ withTimezone: false }),
    display: varchar({ length: 1 }).notNull().default("Y"),
  },
  (t) => [
    // A conversation is read by its pair of users, newest first.
    index("chat_message_pair_idx").on(t.sender_id, t.recipient_id, t.id),
    // Unread badges count by recipient.
    index("chat_message_unread_idx").on(t.recipient_id, t.read_at),
  ]
);

// When each user last had the app open, for the "online" dot.
export const chatPresenceT = pgTable("chat_presence_t", {
  user_id: integer().primaryKey(),
  last_seen_at: timestamp({ withTimezone: false }).notNull().defaultNow(),
});

/* ------------------------------------------------------------------ customs (legacy, unused by UI) */

export const licensesT = pgTable("licenses_t", {
  id: pk(),
  license_number: varchar({ length: 50 }).notNull(),
  bank_id: integer(),
  client_id: integer().notNull(),
  license_cleared_by: integer(),
  entry_post_id: integer(),
  ref_cod: varchar({ length: 50 }),
  type_of_goods_id: integer().notNull(),
  weight: numeric({ precision: 10, scale: 2 }),
  m3: numeric({ precision: 10, scale: 2 }),
  unit_of_measurement_id: integer(),
  fob_declared: numeric({ precision: 15, scale: 2 }),
  insurance: numeric({ precision: 15, scale: 2 }),
  freight: numeric({ precision: 15, scale: 2 }),
  other_costs: numeric({ precision: 15, scale: 2 }),
  transport_mode_id: integer().notNull(),
  invoice_number: varchar({ length: 50 }),
  invoice_file: varchar({ length: 255 }),
  invoice_date: date(),
  currency_id: integer().notNull(),
  supplier: varchar({ length: 255 }),
  license_applied_date: date(),
  license_validation_date: date(),
  license_expiry_date: date(),
  license_file: varchar({ length: 255 }),
  kind_id: integer(),
  payment_method_id: integer(),
  payment_subtype_id: integer(),
  destination_id: integer(),
  fsi: varchar({ length: 100 }),
  aur: varchar({ length: 100 }),
  status: varchar({ length: 20 }).default("ACTIVE"),
  created_by: integer(),
  updated_by: integer(),
  created_at: timestamp({ withTimezone: false }).notNull().defaultNow(),
  updated_at: timestamp({ withTimezone: false }).notNull().defaultNow(),
  display: varchar({ length: 1 }).notNull().default("Y"),
  fob_currency_id: integer().default(1),
  insurance_currency_id: integer().default(1),
  freight_currency_id: integer().default(1),
  other_costs_currency_id: integer().default(1),
});

export const localsT = pgTable("locals_t", {
  id: pk(),
  client_id: integer().notNull(),
  location: integer().notNull(),
  mca_lt_reference: varchar({ length: 100 }).notNull(),
  lot_num: varchar({ length: 100 }),
  horse: varchar({ length: 100 }),
  trailer_1: varchar({ length: 100 }),
  trailer_2: varchar({ length: 100 }),
  transporter: varchar({ length: 100 }),
  nbr_of_bags: integer(),
  weight: numeric({ precision: 10, scale: 2 }),
  arrival_date: date(),
  loading_date: date(),
  bp_details_received_date: date(),
  pv_div_mines_date: date(),
  demande_attestation_date: date(),
  ceec_in: date(),
  ceec_out: date(),
  cgea: varchar({ length: 100 }),
  gov_docs_complete_date: date(),
  disp_date: date(),
  end_of_formalities: date(),
  remarks: text(),
  display: varchar({ length: 1 }).notNull().default("Y"),
  created_by: integer().notNull().default(1),
  updated_by: integer().notNull().default(1),
  created_at: timestamp({ withTimezone: false }).notNull().defaultNow(),
  updated_at: timestamp({ withTimezone: false }).notNull().defaultNow(),
});
