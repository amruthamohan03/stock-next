import * as SecureStore from "expo-secure-store";

/**
 * Talking to the stock server.
 *
 * This is the phone's copy of the web app's `src/lib/api-client.ts` contract:
 * a request never throws, it always resolves to `{ success, message, status }`
 * with a message worth showing. On a LAN that matters more than on the web —
 * the server is someone's PC, and it is routinely off, asleep or on a
 * different Wi-Fi than the phone.
 */
export type ApiResult<T = unknown> = {
  success: boolean;
  message: string;
  /** HTTP status, or 0 when the request never reached the server. */
  status: number;
  data?: T;
};

export type SessionUser = {
  id: number;
  username: string;
  fullName: string;
  email: string;
  roleId: number;
  roleName: string;
  profileImage?: string | null;
};

const TOKEN_KEY = "stock.token";
const SERVER_KEY = "stock.server";
const USER_KEY = "stock.user";
const RELAY_KEY = "stock.relay";

/** Where the dev/office server usually lives; the login screen can change it. */
export const DEFAULT_SERVER = "http://192.168.0.138:3001";

/** Requests give up after this long — a dead LAN host otherwise hangs for ~75s. */
const TIMEOUT_MS = 12_000;

let serverUrl = DEFAULT_SERVER;
let token: string | null = null;

export function getServerUrl() {
  return serverUrl;
}

export async function setServerUrl(url: string) {
  serverUrl = normalizeServer(url);
  await SecureStore.setItemAsync(SERVER_KEY, serverUrl);
}

/** "192.168.0.138:3001/" → "http://192.168.0.138:3001" */
export function normalizeServer(input: string) {
  const trimmed = input.trim().replace(/\/+$/, "");
  if (!trimmed) return DEFAULT_SERVER;
  return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
}

export function getToken() {
  return token;
}

async function setToken(value: string | null) {
  token = value;
  if (value) await SecureStore.setItemAsync(TOKEN_KEY, value);
  else await SecureStore.deleteItemAsync(TOKEN_KEY);
}

/** Load the saved server + token at launch. */
export async function restore() {
  const [savedServer, savedToken] = await Promise.all([
    SecureStore.getItemAsync(SERVER_KEY),
    SecureStore.getItemAsync(TOKEN_KEY),
  ]);
  if (savedServer) serverUrl = savedServer;
  token = savedToken;
  return { serverUrl, token };
}

const NETWORK_ERROR =
  "Can't reach the server. Check the Wi-Fi, the server address, and that the server is running.";
const TIMEOUT_ERROR = "The server took too long to answer. Is it awake?";
const SESSION_EXPIRED = "Your session has expired. Please sign in again.";
const SERVER_ERROR = "Something went wrong on the server. Please try again.";

export async function apiRequest<T = unknown>(
  path: string,
  options: Omit<RequestInit, "body"> & { body?: unknown } = {}
): Promise<ApiResult<T>> {
  const { body, headers, ...rest } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(`${serverUrl}${path}`, {
      ...rest,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    const aborted = (e as Error)?.name === "AbortError";
    return { success: false, message: aborted ? TIMEOUT_ERROR : NETWORK_ERROR, status: 0 };
  } finally {
    clearTimeout(timer);
  }

  let json: (Partial<ApiResult<T>> & Record<string, unknown>) | null = null;
  try {
    json = await res.json();
  } catch {
    // Not JSON — an HTML error page, or an empty body.
  }

  if (res.status === 401) {
    return {
      success: false,
      message: (json?.message as string) || SESSION_EXPIRED,
      status: 401,
    };
  }

  const message =
    typeof json?.message === "string" && json.message
      ? json.message
      : res.ok
        ? ""
        : SERVER_ERROR;

  return {
    success: typeof json?.success === "boolean" ? json.success : res.ok,
    message,
    status: res.status,
    data: (json ?? undefined) as T,
  };
}

export const apiGet = <T = unknown>(path: string) => apiRequest<T>(path);
export const apiPost = <T = unknown>(path: string, body?: unknown) =>
  apiRequest<T>(path, { method: "POST", body });

/* ------------------------------------------------------------------ auth */

/**
 * How to reach the Google Sheet relay when this PC can't be reached. The
 * server hands it out on login and on every launch on the office Wi-Fi.
 */
export type RelayInfo = { url: string; token: string; expiresAt: string };

/** "server" = talking to the PC directly; "relay" = through the Google Sheet. */
export type Mode = "server" | "relay";

export type Boot =
  | { user: SessionUser; mode: Mode }
  | { user: null; message: string };

let relay: RelayInfo | null = null;

export function getRelay(): RelayInfo | null {
  if (!relay) return null;
  return new Date(relay.expiresAt).getTime() > Date.now() ? relay : null;
}

async function remember(user: SessionUser, nextRelay: RelayInfo | null | undefined) {
  relay = nextRelay ?? null;
  await Promise.all([
    SecureStore.setItemAsync(USER_KEY, JSON.stringify(user)),
    relay
      ? SecureStore.setItemAsync(RELAY_KEY, JSON.stringify(relay))
      : SecureStore.deleteItemAsync(RELAY_KEY),
  ]);
}

export async function login(username: string, password: string) {
  const result = await apiRequest<{ token: string; user: SessionUser; relay: RelayInfo | null }>(
    "/api/auth/login",
    { method: "POST", body: { username, password, rememberMe: true } }
  );
  if (result.success && result.data?.token) {
    await setToken(result.data.token);
    await remember(result.data.user, result.data.relay);
  }
  return result;
}

export async function logout() {
  relay = null;
  await Promise.all([
    setToken(null),
    SecureStore.deleteItemAsync(USER_KEY),
    SecureStore.deleteItemAsync(RELAY_KEY),
  ]);
}

/**
 * Decide how to start: straight in against the PC, in through the Google
 * Sheet when the PC can't be reached, or back to the login screen.
 */
export async function boot(): Promise<Boot> {
  if (!token) return { user: null, message: "" };

  const result = await apiGet<{ user: SessionUser; relay: RelayInfo | null }>("/api/auth/me");
  if (result.success && result.data?.user) {
    await remember(result.data.user, result.data.relay);
    return { user: result.data.user, mode: "server" };
  }
  if (result.status === 401) {
    await logout();
    return { user: null, message: result.message };
  }

  // The PC is off, asleep or on another network. Carry on through the Sheet
  // if this phone has signed in before and its relay pass is still valid.
  const [savedUser, savedRelay] = await Promise.all([
    SecureStore.getItemAsync(USER_KEY),
    SecureStore.getItemAsync(RELAY_KEY),
  ]);
  relay = savedRelay ? (JSON.parse(savedRelay) as RelayInfo) : null;
  if (savedUser && getRelay()) {
    return { user: JSON.parse(savedUser) as SessionUser, mode: "relay" };
  }
  return {
    user: null,
    message: relay
      ? "Remote access has expired. Sign in once on the college Wi-Fi to renew it."
      : result.message,
  };
}

/* ----------------------------------------------------------------- stock */

export type StockRow = {
  id: number;
  transaction_date: string;
  item_name: string | null;
  location: string | null;
  transaction_type: string;
  receipt_qty: number | null;
  issue_qty: number | null;
  balance_qty: number | null;
  item_status: string | null;
  to_name: string | null;
  from_name: string | null;
  remarks: string | null;
};

export type StockPage = {
  rows: StockRow[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
};

export function fetchStock(search: string, page: number, pageSize = 20) {
  const q = new URLSearchParams({ search, page: String(page), pageSize: String(pageSize) });
  return apiGet<StockPage>(`/api/stock?${q.toString()}`);
}

export type Opt = { id: number; name: string };
export type ItemOpt = { key: string; name: string; has_ledger: boolean; group_id: number | null };
export type StockOptions = {
  stockBooks: ItemOpt[];
  groups: Opt[];
  departments: Opt[];
  registers: (Opt & { book_no: number | null; volume: string | null })[];
  locations: Opt[];
  indentBooks: (Opt & { book_no: number | null })[];
};

export const fetchStockOptions = () => apiGet<StockOptions>("/api/stock/options");

export type NewStockEntry = {
  stock_book_id: string;
  new_location_id?: number | string;
  department_id: number | string;
  transaction_type: string;
  transaction_date: string;
  qty: string | number;
  stock_book_master_id?: number | string;
  stock_book_page_no?: string;
  issued_to_location_id?: number | string;
  item_status?: string;
  remarks?: string;
  description?: string;
  /** One per unit received; left out, the entry has no serials. */
  serials?: { id?: number; serial_no: string; location_id?: string }[];
};

export const createStockEntry = (entry: NewStockEntry) => apiPost("/api/stock", entry);

/**
 * A stored entry as `GET /api/stock/:id` returns it — every field the web form
 * edits, as strings. The phone edits some of them and sends the rest back as
 * they were, because `PUT /api/stock` rewrites the whole entry.
 */
export type StoredStockEntry = Record<string, unknown> & {
  id: number;
  stock_book_id: string;
  stock_book_master_id: string;
  stock_book_page_no: string;
  issued_to_location_id: string;
  department_id: string;
  transaction_type: string;
  transaction_date: string;
  qty: string;
  item_status: string;
  description: string;
  remarks: string;
  serials: { id?: number; serial_no: string; location_id: string }[];
};

export const fetchStockEntry = (id: number) => apiGet<{ entry: StoredStockEntry }>(`/api/stock/${id}`);

export const updateStockEntry = (entry: Record<string, unknown>) =>
  apiRequest("/api/stock", { method: "PUT", body: entry });
