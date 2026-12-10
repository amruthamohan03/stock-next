import { useCallback, useEffect, useState } from "react";
import { apiGet, apiPost, type ApiResult, type SessionUser, type StockRow } from "./api";
import type { GradName } from "./ui";
import type { IconName } from "./kit";

/**
 * Typed calls to the server's read-only `/api/mobile/*` endpoints and the
 * existing chat API, plus the labels/colours each module uses on the phone.
 * Shapes mirror the server queries (`src/lib/*-queries.ts`).
 */

/* ------------------------------------------------------------------ hook */

/**
 * Load once on mount and on demand. `reload` keeps what's on screen while it
 * refreshes (pull-to-refresh); the first load shows a spinner instead.
 * A change of `key` (a filter, a period) fetches again, keeping the old data
 * on screen until the new answer lands.
 */
export function useLoad<T>(fetcher: () => Promise<ApiResult<T>>, key?: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const apply = useCallback((r: ApiResult<T>) => {
    if (r.success && r.data) {
      setData(r.data);
      setError("");
    } else {
      setError(r.message || "Something went wrong.");
    }
    setRefreshing(false);
  }, []);

  useEffect(() => {
    fetcher().then(apply);
    // The fetcher is a module-level function or closes over `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apply, key]);

  const reload = useCallback(() => {
    setRefreshing(true);
    return fetcher().then(apply);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apply, key]);

  return { data, error, refreshing, reload, loading: !data && !error };
}

/* -------------------------------------------------------------- shared */

export type FileRow = {
  id: number;
  category: string;
  title: string | null;
  file_name: string | null;
  file_type: string | null;
  file_size: number | null;
  created_at: string | null;
};

export type Access = {
  stock: boolean;
  studyMaterial: boolean;
  committee: boolean;
  fdp: boolean;
  chat: boolean;
  /** Live stock register and the group summary (the website's Reports menu). */
  reports: boolean;
  indent: boolean;
  daybook: boolean;
};

/** "2026-09-15" or an ISO timestamp → "15 Sep 2026". */
export function niceDate(value: string | null | undefined) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/* ---------------------------------------------------------------- home */

export type Home = {
  user: SessionUser;
  access: Access;
  counts: Record<
    | "items"
    | "transactions"
    | "stock_books"
    | "units"
    | "indents"
    | "materials"
    | "committees"
    | "events"
    | "fdps"
    | "staff"
    | "departments",
    number
  >;
  unread: number;
  recent: StockRow[];
};

export const fetchHome = () => apiGet<Home>("/api/mobile/home");

/* ------------------------------------------------------ study material */

export type Material = {
  id: number;
  title: string;
  material_type: string;
  semester: string | null;
  scheme: string | null;
  academic_year: string | null;
  exam_session: string | null;
  module_no: string | null;
  created_at: string | null;
  subject_name: string | null;
  subject_code: string | null;
  department_name: string | null;
  uploader_name: string | null;
  file_count: number;
  description?: string | null;
};

export const MATERIAL_TYPE: Record<string, { label: string; grad: GradName; icon: IconName }> = {
  LAB_MANUAL: { label: "Lab Manual", grad: "blue", icon: "flask" },
  NOTES: { label: "Notes", grad: "green", icon: "document-text" },
  QUESTION_PAPER: { label: "Question Paper", grad: "amber", icon: "help-circle" },
  SYLLABUS: { label: "Syllabus", grad: "violet", icon: "list" },
  ASSIGNMENT: { label: "Assignment", grad: "rose", icon: "create" },
  REFERENCE: { label: "Reference", grad: "teal", icon: "library" },
  OTHER: { label: "Other", grad: "slate", icon: "folder" },
};
export const materialType = (v: string | null) => MATERIAL_TYPE[v ?? ""] ?? MATERIAL_TYPE.OTHER;

export const fetchMaterials = () => apiGet<{ rows: Material[] }>("/api/mobile/study-material");
export const fetchMaterial = (id: number) =>
  apiGet<{ material: Material; files: FileRow[] }>(`/api/mobile/study-material/${id}`);

/* ----------------------------------------------------------- committee */

export type Committee = {
  id: number;
  name: string;
  committee_type: string | null;
  academic_year: string | null;
  order_no: string | null;
  order_date: string | null;
  member_count: number;
  file_count: number;
  has_order: boolean;
  convenor: string | null;
  chairman: string | null;
  member_avatars: { name: string; role: string }[];
};

export type CommitteeDetail = {
  committee: Committee & { description: string | null };
  members: { id: number; member_name: string; designation: string | null; member_role: string | null }[];
  events: { id: number; name: string; subtitle: string | null; start_date: string | null; status: string | null }[];
  files: FileRow[];
};

export const COMMITTEE_TYPE: Record<string, { label: string; grad: GradName; icon: IconName }> = {
  ARTS: { label: "Arts", grad: "violet", icon: "color-palette" },
  SPORTS: { label: "Sports", grad: "green", icon: "football" },
  ACADEMIC: { label: "Academic", grad: "ocean", icon: "school" },
  ANTI_RAGGING: { label: "Anti-Ragging", grad: "rose", icon: "shield-checkmark" },
  OTHER: { label: "Other", grad: "amber", icon: "people" },
};
export const committeeType = (v: string | null) => COMMITTEE_TYPE[v ?? ""] ?? COMMITTEE_TYPE.OTHER;

export const MEMBER_ROLE: Record<string, { label: string; color: string }> = {
  CHAIRMAN: { label: "Chairman", color: "#f59e0b" },
  CONVENOR: { label: "Convenor", color: "#22d3ee" },
  ADVISER: { label: "Adviser", color: "#a78bfa" },
  SECRETARY: { label: "Secretary", color: "#34d399" },
  MEMBER: { label: "Member", color: "#93b3bf" },
  STUDENT: { label: "Student Rep", color: "#f472b6" },
};
export const memberRole = (v: string | null) => MEMBER_ROLE[v ?? ""] ?? MEMBER_ROLE.MEMBER;

export const fetchCommittees = () => apiGet<{ rows: Committee[] }>("/api/mobile/committee");
export const fetchCommittee = (id: number) => apiGet<CommitteeDetail>(`/api/mobile/committee/${id}`);

/* ----------------------------------------------------------------- fdp */

export type Fdp = {
  id: number;
  title: string;
  faculty_name: string | null;
  staff_name: string | null;
  staff_designation?: string | null;
  organizer: string | null;
  collaborator?: string | null;
  mode: string | null;
  venue?: string | null;
  start_date: string | null;
  end_date: string | null;
  academic_year: string | null;
  topics: string | null;
  remarks?: string | null;
  subject_name: string | null;
  department_name: string | null;
  file_count?: number;
  has_certificate?: boolean;
};

export const FDP_MODE: Record<string, { label: string; grad: GradName; icon: IconName }> = {
  ONLINE: { label: "Online", grad: "ocean", icon: "globe" },
  OFFLINE: { label: "Offline", grad: "green", icon: "business" },
  HYBRID: { label: "Hybrid", grad: "violet", icon: "git-merge" },
};
export const fdpMode = (v: string | null) => FDP_MODE[v ?? ""] ?? FDP_MODE.OFFLINE;

/** Topics are stored one per line (or comma-separated in older rows). */
export const topicList = (topics: string | null) =>
  (topics ?? "")
    .split(/\r?\n|,/)
    .map((s) => s.trim())
    .filter(Boolean);

/** "3 days" from inclusive start/end dates. */
export function fdpDays(start: string | null, end: string | null) {
  if (!start) return "";
  const a = new Date(start).getTime();
  const b = new Date(end || start).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return "";
  const days = Math.round((b - a) / 86_400_000) + 1;
  return days === 1 ? "1 day" : `${days} days`;
}

export const fetchFdps = () => apiGet<{ rows: Fdp[] }>("/api/mobile/fdp");
export const fetchFdp = (id: number) => apiGet<{ fdp: Fdp; files: FileRow[] }>(`/api/mobile/fdp/${id}`);

/* ---------------------------------------------------------------- chat */

export type ChatContact = {
  id: number;
  full_name: string;
  role_name: string | null;
  online: boolean;
  last_body: string | null;
  last_at: string | null;
  last_mine: boolean | null;
  unread: number;
};

export type ChatFile = { id: number; name: string; type: string; size: number };

export type ChatMessage = {
  id: number;
  sender_id: number;
  body: string;
  created_at: string;
  read: boolean;
  files: ChatFile[];
};

export type ChatPerms = { view: boolean; send: boolean; remove: boolean };

export const fetchContacts = () =>
  apiGet<{ me: number; perms: ChatPerms; unread: number; contacts: ChatContact[] }>("/api/chat");
export const fetchThread = (withId: number) =>
  apiGet<{ messages: ChatMessage[] }>(`/api/chat/messages?with=${withId}`);
export const sendMessage = (to: number, body: string) => apiPost("/api/chat/messages", { to, body });

/** Chat timestamps are "YYYY-MM-DD HH:MM:SS" server-local: show time today, date otherwise. */
export function chatTime(value: string | null) {
  if (!value) return "";
  const d = new Date(value.replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return value;
  const today = new Date().toDateString() === d.toDateString();
  return today
    ? d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })
    : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}
