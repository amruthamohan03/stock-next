import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getSession, type SessionUser } from "@/lib/session";
import { CHAT_MENU_URL } from "@/lib/chat";

/**
 * Shared plumbing for the mobile app's read-only `/api/mobile/*` endpoints.
 *
 * The phone shows a module only when the role may view it on the website:
 * the same `role_menu_mapping_t.can_view` that drives the sidebar, keyed by the
 * menu URL(s) a module is stored under in `menu_master_t` (legacy aliases
 * included, as in `menu-map.ts`). Super Admin (role 1) sees everything.
 */
export const MOBILE_MODULES = {
  stock: ["stock", "stockbooks", "stock/stockBooks"],
  studyMaterial: ["study-material", "studymaterial"],
  committee: ["committee"],
  fdp: ["fdp"],
  chat: [CHAT_MENU_URL],
  reports: ["live", "report/live", "custom", "report/custom", "book", "report/book"],
  indent: ["indent", "indent-book"],
  daybook: ["daybook"],
} as const;

export type MobileModule = keyof typeof MOBILE_MODULES;
export type ModuleAccess = Record<MobileModule, boolean>;

const ALL_URLS = Object.values(MOBILE_MODULES).flat();

/** Which modules a role may view — one query for all of them. */
export async function moduleAccess(roleId: number): Promise<ModuleAccess> {
  const keys = Object.keys(MOBILE_MODULES) as MobileModule[];
  if (roleId === 1) return Object.fromEntries(keys.map((k) => [k, true])) as ModuleAccess;

  const rows = (await db.execute(sql`
    SELECT DISTINCT m.url
    FROM role_menu_mapping_t rm
    JOIN menu_master_t m ON m.id = rm.menu_id AND m.display = 'Y'
    WHERE rm.role_id = ${roleId} AND rm.can_view = 1
      AND m.url IN (${sql.join(ALL_URLS.map((u) => sql`${u}`), sql`, `)})
  `)) as unknown as { url: string }[];
  const visible = new Set(rows.map((r) => r.url));

  return Object.fromEntries(
    keys.map((k) => [k, MOBILE_MODULES[k].some((u) => visible.has(u))])
  ) as ModuleAccess;
}

const fail = (message: string, status: number) =>
  NextResponse.json({ success: false, message }, { status });

/**
 * The signed-in user, provided their role may view `module`; otherwise the
 * 401/403 response to return.
 */
export async function requireModule(
  module: MobileModule
): Promise<{ session: SessionUser } | { error: NextResponse }> {
  const session = await getSession();
  if (!session) return { error: fail("Your session has expired. Please sign in again.", 401) };
  const access = await moduleAccess(session.roleId);
  if (!access[module]) return { error: fail("Your role doesn't have access to this section.", 403) };
  return { session };
}

/** "12" → 12; anything else → null. */
export function idParam(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export const notFound = (what: string) => fail(`That ${what} doesn't exist or has been removed.`, 404);
