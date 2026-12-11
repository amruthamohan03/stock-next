# GPCN Stock — mobile app

An Expo (React Native) client for the stock and campus system, talking to the
Next.js server **on the local network** (or over USB with `adb reverse`).

Five tabs (only the sections the user's role may view on the website appear):

- **Home**: dashboard with colour-coded count cards, quick actions, recent
  stock activity and unread chats (`GET /api/mobile/home`).
- **Stock**: a stock dashboard — units on hand, movement in a chosen period
  (this month, last 3 months, academic or financial year, all time), receipts
  against issues for 12 months, item condition, transaction types, stock by
  location, most stocked items, the indent pipeline and what's running low —
  and the reports behind it: the ledger and new entries (`/api/stock`), stock
  balances with each item's own ledger, the live stock register, the group
  summary, indents and the day book (`/api/mobile/reports/*`). Each report
  shows only if the role may open its page on the website. Away from the
  Wi-Fi it switches to stock levels through the Google Sheet (see below).
- **Study**: study materials, searchable, filtered by type and semester, with
  files that open on the phone (`/api/mobile/study-material`).
- **Chat**: contacts with unread and online status, plus conversations that
  check for new messages every 4 seconds (`/api/chat`, `/api/chat/messages`).
- **More**: committees (members, events, orders) and faculty development
  programmes (`/api/mobile/committee`, `/api/mobile/fdp`), the profile,
  connection info and sign out.

The theme is cyan on a deep navy base. The tokens are in `src/ui.tsx` (`t`,
`GRAD`), and the shared visual components (gradient cards, hero headers,
chips, avatars, states) are in `src/kit.tsx`. Files are downloaded with the
session token and opened in Android's viewer (`src/files.ts`). Navigation
is plain state with no router: the tabs plus a stack of detail screens
(`src/nav.ts`, `App.tsx`).

## How it talks to the server

- `POST /api/auth/login` returns a JWT; the app keeps it in `expo-secure-store`
  and sends it as `Authorization: Bearer …` on every request.
- `GET /api/auth/me` validates that token at launch.
- `GET /api/stock?search=&page=&pageSize=` — the ledger, searched and paged on
  the server.
- `GET /api/stock/options` — the dropdown data (items, groups, departments,
  registers, locations), the same loader the web form uses.
- `POST /api/stock` — a new entry. The server validates and recomputes the
  ledger, so the app only collects fields and shows what comes back. A receipt
  can carry `serials: [{ serial_no, location_id? }]`, one per unit — filled on
  the phone as a continuous run (prefix + starting number) or typed one per
  line; a unit with no location stays at its stock book's location.
- `GET /api/stock/:id` + `PUT /api/stock` — editing an entry from the ledger
  (tap a card). The GET returns every field the web form edits plus its units
  (`src/app/(dashboard)/stock/entry.ts`, shared with the web edit page); the
  phone changes what it shows and sends the rest back unchanged, since PUT
  rewrites the whole entry. Each unit has its own serial and location row.
- `GET /api/stock/serials?search=&page=&pageSize=` and
  `PATCH /api/stock/serials { id, serial_no, location_id }` — the Serial
  numbers screen: every unit, and changing one unit's serial or location.
  Serials are unique per item (409 when one is already used). Serials need the
  office server; entries sent through the Google Sheet relay carry none.
- `GET /api/mobile/reports/{overview,balances,ledger,live,groups,indents,daybook}`
  — the stock reports, with `from`/`to` dates where a period applies and
  `id` for one stock book's ledger. The queries are `src/lib/stock-reports.ts`,
  the same ones the website's report pages run. Charts are drawn with plain
  views (`src/charts.tsx`), so they need no native module.

`src/api.ts` mirrors the web app's `apiRequest` contract: it never throws and
always resolves to `{ success, message, status, data }`. It also times out
after 12s, because a LAN server that is asleep otherwise hangs the UI.

## Away from the college Wi-Fi (Google Sheet relay)

When the PC can't be reached, the app switches to a Google Apps Script web
app backed by a Google Sheet (`sheet-relay/` in the project root). In that
mode:

- **Stock Levels** (`src/StockLevelsScreen.tsx`) shows balances from the
  Sheet's Stock tab, as last published by the PC. The live ledger needs the
  server.
- **New entry** uses the Sheet's lists. It saves the entry to a local outbox
  (AsyncStorage) and then sends it to the Sheet's Inbox. Entries leave the
  outbox only once the relay confirms their uuid.
- **Sync** (`src/SyncScreen.tsx`) shows the outbox and every entry sent,
  marked PENDING, APPLIED or ERROR by the PC's worker (`npm run sheet:watch`).

The relay URL and a 30-day relay pass come from `/api/auth/login` and
`/api/auth/me`, so the phone needs no extra configuration. It does need to
sign in once on the Wi-Fi. All of the relay code is in `src/relay.ts`. Setup
steps are in [sheet-relay/README.md](../sheet-relay/README.md).

## Running it

The server and the phone must be on the **same Wi-Fi**.

1. Start the stock server on the PC (`npm run dev` in the project root). It
   listens on every interface already — note the PC's LAN address, e.g.
   `http://192.168.0.138:3001`.
2. Allow the port through Windows Firewall **once**, in an Administrator
   PowerShell:
   ```powershell
   New-NetFirewallRule -DisplayName "Stock app (LAN) 3001" -Direction Inbound -Protocol TCP -LocalPort 3001 -Action Allow -Profile Private
   ```
3. Check it from the phone's browser: open that address. If the login page
   appears, the app will work too.
4. Start the app:
   ```bash
   cd mobile
   npm install      # first time only
   npx expo start
   ```
   Scan the QR code with **Expo Go** (Android or iOS).
5. On the login screen, set **Server** to the PC's address and sign in with the
   same username and password as the website. The address is saved.

### The server address changes

It is a DHCP address, so it moves. Either give the PC a static/reserved IP on
the router, or re-enter the address on the login screen when it changes — that
field is on the login screen for exactly this reason.

## Building an installable app

```bash
npm install -g eas-cli
eas login
eas build -p android --profile preview   # APK to sideload
```

iOS needs an Apple Developer account to install outside Expo Go.

Plain HTTP to a LAN address is allowed deliberately: `android.usesCleartextTraffic`
and iOS `NSAllowsLocalNetworking` in `app.json`. If the server ever moves to
HTTPS, both can go.

## Not in this version

- **Photos / attachments.** `/api/attachment` is tied to committees and events,
  not stock entries; adding bill photos means a stock attachment endpoint first.
- **Barcode scanning.** Nothing to scan yet — all 151 items have an empty
  `item_code`. Fill those in and a scanner becomes worth building.
- **Editing indents, printing reports, masters.** The phone reads indents and
  reports; creating indents, the printable KFC forms and the masters stay on
  the website.
