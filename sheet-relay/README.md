# Google Sheet relay: using the mobile app away from the college Wi-Fi

The stock server only runs on the office PC, so a phone can reach it only on
the same Wi-Fi. The relay covers every other case. A Google Sheet, with a
small Apps Script attached, sits between the phone and the PC:

```
 Phone (anywhere) ──► Apps Script web app ──► Google Sheet "Inbox" tab
                                                   ▲   │
                       publish stock levels/lists  │   │  pull PENDING rows
                                                   │   ▼
                                 Office PC: npm run sheet:watch
                                                   │
                                                   ▼
                                              PostgreSQL
```

- **PostgreSQL stays the source of truth.** A row in the Inbox is only a
  request. The worker on the PC runs it through the same validation and ledger
  code as the website (`src/lib/stock-entry.ts`), then marks it **APPLIED**
  with the ledger transaction id, or **ERROR** with the reason.
- **The PC needs no public address.** It only makes outgoing HTTPS calls to
  Google. While the PC is off, entries wait in the Sheet.
- **No row is applied twice.** Every row has a uuid, and `sheet_sync_log_t`
  records each one that was applied.
- **People can type rows into the Sheet directly as well**, not only through
  the app (see [Typing entries into the Sheet](#typing-entries-into-the-sheet)).

## One-time setup (about 10 minutes)

### 1. Make two secrets

Run this twice in the project folder and keep both values:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

The first is **RELAY_SECRET**. It signs the phone's remote-access pass and must
be different from `AUTH_SECRET`. The second is **WORKER_KEY**, which only the
PC's worker uses.

### 2. Create the Sheet and the script

1. Sign in with the college's Google account and create a blank Google Sheet,
   named for example *GPCN Stock Sync*.
2. Open **Extensions → Apps Script**. Delete what's in `Code.gs`, paste
   in [`Code.gs`](./Code.gs), and save.
3. Open **Project Settings (gear icon) → Script properties** and add:
   - `RELAY_SECRET`: the first value
   - `WORKER_KEY`: the second value
4. Back in the editor, choose **`setup`** in the function list and click
   **Run**. Approve the permissions it asks for. It creates the tabs
   (Inbox, Items, Stock, Departments, Locations, Registers, Groups, Sync) and
   adds dropdowns to the Inbox.
5. Click **Deploy → New deployment**, set the type to **Web app**, and choose:
   - Execute as: **Me**
   - Who has access: **Anyone**

   Click **Deploy** and copy the **Web app URL**, which ends in `/exec`.

"Anyone" only means the URL answers requests. Every phone request must carry a
pass signed with `RELAY_SECRET`, and every worker request needs `WORKER_KEY`.
The Sheet itself stays private to whoever you share it with.

### 3. Tell the stock app

Add these to `.env` in the project folder:

```ini
SHEET_RELAY_URL=https://script.google.com/macros/s/…/exec
SHEET_RELAY_KEY=<WORKER_KEY>
RELAY_SECRET=<RELAY_SECRET>
SHEET_SYNC_INTERVAL=60
```

Restart the stock server so it picks the values up. From then on, signing in
on the phone also gives it a 30-day remote-access pass, and the pass is
renewed every time the app opens on the office Wi-Fi.

### 4. Start the worker

```bash
npm run sheet:sync     # one pass, to check it works and fill the tabs
npm run sheet:watch    # keep syncing every minute; leave it running
```

With PM2 you can run it in the background and keep it running across reboots:

```bash
pm2 start ecosystem.config.cjs --only sheet-sync
pm2 save
```

## Using it on the phone

1. Sign in once while on the college Wi-Fi. This gives the phone its pass.
2. Away from the Wi-Fi, the app sees that the office server can't be reached
   and switches to the Sheet on its own:
   - **Stock Levels** shows each item's balance per location, as last
     published by the PC. The header says how old that copy is.
   - **+ New entry** opens the same form as before. The entry is saved on the
     phone first, then sent to the Sheet.
   - **Sync** lists entries still on the phone and everything sent, with its
     status: *Waiting for PC*, *Saved* (with the ledger entry number), or
     *Rejected* (with the reason).
3. With no signal at all, entries stay on the phone and are sent the next time
   the app refreshes or opens.

## Typing entries into the Sheet

Add a row on the **Inbox** tab and fill in:

| Column | What to put |
|---|---|
| `username` | Your stock-app username. The entry is recorded as yours. |
| `item` | Pick from the dropdown, which comes from the Items tab. |
| `kept_at` | Only needed for an item with no stock book yet (`has_ledger` = N on Items). |
| `department` | Pick from the dropdown. |
| `type` | RECEIPT, ISSUE or ADJUSTMENT. |
| `date` | The transaction date. |
| `qty` | Quantity. For ADJUSTMENT, a minus sign reduces stock. |
| `issued_to`, `register`, `page_no`, `item_status`, `remarks` | Optional. |

Leave the grey columns empty. The worker fills them in and sets `status`.
Anyone who can edit the Sheet can enter rows under any username, so give edit
access only to people you'd trust with the stock ledger. Phone users don't
need access to the Sheet at all.

## Changing the script later

After editing `Code.gs`, go to **Deploy → Manage deployments → ✏️ →
Version: New version → Deploy**. The URL stays the same, so nothing else
needs to change.

## Limits and troubleshooting

- **The phone's stock levels are a copy.** They are as fresh as the PC's last
  sync. Two people working remotely can both issue the last unit. The second
  entry still goes through, as it would on the website.
- **"Remote access has expired"**: the phone hasn't been on the college Wi-Fi
  for 30 days. Open the app there once.
- **"Answered with a web page instead of data"**: the deployment isn't set to
  *Who has access: Anyone*, or the URL in `.env` is the editor URL instead of
  the `/exec` one.
- **Worker says "Wrong worker key"**: `SHEET_RELAY_KEY` in `.env` doesn't match
  the script's `WORKER_KEY` property.
- **Phone says remote access isn't set up**: `.env` had no relay settings when
  the phone signed in. Add them, restart the server, then open the app once on
  the Wi-Fi.
