import AsyncStorage from "@react-native-async-storage/async-storage";
import { getRelay, type ApiResult, type StockOptions } from "./api";

/**
 * Working through the Google Sheet when the office PC can't be reached.
 *
 * The relay is a Google Apps Script web app (`sheet-relay/Code.gs` in the
 * project). It never touches the database: entries land in the Sheet's Inbox
 * as PENDING, and the sync worker on the PC applies them — through the same
 * validation as the website — next time it runs. So "sent" here means
 * "queued", and the Sync screen shows what each entry became.
 *
 * Entries go into a local outbox first and leave it only once the relay has
 * acknowledged their uuid, so no signal at all still loses nothing.
 */

const OUTBOX_KEY = "stock.outbox";
const SNAPSHOT_KEY = "stock.snapshot";
const TIMEOUT_MS = 25_000; // Apps Script cold starts take a few seconds.

/* ----------------------------------------------------------------- types */

/** One entry as the relay stores it: names for people reading the Sheet, ids for the worker. */
export type RelayEntry = {
  uuid: string;
  item: string;
  kept_at: string;
  department: string;
  type: string;
  date: string;
  qty: string;
  issued_to: string;
  register: string;
  page_no: string;
  item_status: string;
  remarks: string;
  ids: {
    stock_book_id: string;
    new_location_id?: string;
    department_id: string;
    issued_to_location_id?: string;
    stock_book_master_id?: string;
  };
};

export type OutboxEntry = RelayEntry & { created_at: string };

type Named = { id: number; name: string };

export type Snapshot = {
  syncedAt: string;
  items: { key: string; item: string; group: string; has_ledger: string }[];
  stock: { key: string; item: string; location: string; balance: number; group: string }[];
  departments: Named[];
  locations: Named[];
  registers: Named[];
  groups: Named[];
};

export type Submission = {
  uuid: string;
  submitted_at: string;
  item: string;
  type: string;
  qty: number | string;
  date: string;
  status: "PENDING" | "APPLIED" | "ERROR" | string;
  message: string;
  transaction_id: number | null;
};

/* ------------------------------------------------------------------ call */

const NOT_SET_UP = "Remote access isn't set up. Ask the office to configure the Google Sheet relay.";
const BAD_DEPLOYMENT =
  "The Google Sheet relay answered with a web page instead of data. Ask the office to check its deployment.";
const OFFLINE ="No internet connection. Your entries are kept on this phone until you're back online.";

async function relayCall<T>(action: string, payload: Record<string, unknown> = {}): Promise<ApiResult<T>> {
  const relay = getRelay();
  if (!relay) return { success: false, message: NOT_SET_UP, status: 0 };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    // text/plain keeps this a "simple" request; Apps Script replies with a
    // redirect to the result, which fetch follows.
    const res = await fetch(relay.url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action, token: relay.token, ...payload }),
      signal: controller.signal,
    });
    let json: { success?: boolean; message?: string; status?: number } & T;
    try {
      json = await res.json();
    } catch {
      // A Google sign-in or error page: the web app isn't deployed for "Anyone".
      return { success: false, message: BAD_DEPLOYMENT, status: res.status };
    }
    return {
      success: Boolean(json.success),
      message: json.message ?? "",
      status: json.status ?? res.status,
      data: json,
    };
  } catch (e) {
    const aborted = (e as Error)?.name === "AbortError";
    return {
      success: false,
      message: aborted ? "Google took too long to answer. Try again in a moment." : OFFLINE,
      status: 0,
    };
  } finally {
    clearTimeout(timer);
  }
}

/* ---------------------------------------------------------------- outbox */

/** Unique enough to make re-sends idempotent; the relay drops a uuid it has seen. */
export function newUuid() {
  const rand = () => Math.random().toString(16).slice(2, 10);
  return `${Date.now().toString(16)}-${rand()}-${rand()}`;
}

export async function readOutbox(): Promise<OutboxEntry[]> {
  const raw = await AsyncStorage.getItem(OUTBOX_KEY);
  return raw ? (JSON.parse(raw) as OutboxEntry[]) : [];
}

async function writeOutbox(entries: OutboxEntry[]) {
  await AsyncStorage.setItem(OUTBOX_KEY, JSON.stringify(entries));
}

export async function queueEntry(entry: RelayEntry) {
  const outbox = await readOutbox();
  outbox.push({ ...entry, created_at: new Date().toISOString() });
  await writeOutbox(outbox);
}

/**
 * Send whatever is waiting. Entries leave the outbox only when the relay
 * confirms their uuid, so a dropped connection mid-send loses nothing and a
 * retry can't double-post.
 */
export async function flushOutbox(): Promise<ApiResult & { sent: number; remaining: number }> {
  const outbox = await readOutbox();
  if (!outbox.length) return { success: true, message: "", status: 200, sent: 0, remaining: 0 };

  const result = await relayCall<{ accepted: string[] }>("submit", {
    entries: outbox.map(({ created_at: _created, ...entry }) => entry),
  });
  if (!result.success) return { ...result, sent: 0, remaining: outbox.length };

  const accepted = new Set(result.data?.accepted ?? []);
  // Re-read: another flush or a new entry may have changed it meanwhile.
  const left = (await readOutbox()).filter((e) => !accepted.has(e.uuid));
  await writeOutbox(left);
  return { ...result, sent: accepted.size, remaining: left.length };
}

/* -------------------------------------------------------------- snapshot */

/**
 * Dropdown lists and stock levels as last published by the office PC. Falls
 * back to the copy saved on the phone, so the entry form still opens offline.
 */
export async function loadSnapshot(): Promise<{ snapshot: Snapshot | null; message: string; cached: boolean }> {
  const result = await relayCall<Snapshot>("snapshot");
  if (result.success && result.data) {
    await AsyncStorage.setItem(SNAPSHOT_KEY, JSON.stringify(result.data));
    return { snapshot: result.data, message: "", cached: false };
  }
  const raw = await AsyncStorage.getItem(SNAPSHOT_KEY);
  return { snapshot: raw ? (JSON.parse(raw) as Snapshot) : null, message: result.message, cached: true };
}

/** The Sheet's lists in the shape the entry form already takes from the server. */
export function optionsFromSnapshot(snap: Snapshot): StockOptions {
  const groupId = new Map(snap.groups.map((g) => [g.name, g.id]));
  return {
    stockBooks: snap.items.map((i) => ({
      key: i.key,
      name: i.item,
      has_ledger: i.has_ledger === "Y",
      group_id: groupId.get(i.group) ?? null,
    })),
    groups: snap.groups,
    departments: snap.departments,
    locations: snap.locations,
    registers: snap.registers.map((r) => ({ ...r, book_no: null, volume: null })),
    indentBooks: [],
  };
}

export const fetchSubmissions = () => relayCall<{ rows: Submission[] }>("mine");

/** "2026-12-09T05:10:00Z" → "4 min ago" */
export function ago(iso: string) {
  const ms = Date.now() - new Date(iso).getTime();
  if (!iso || Number.isNaN(ms)) return "never";
  const min = Math.round(ms / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}
