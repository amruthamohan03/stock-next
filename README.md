# Stock Management — Next.js + PostgreSQL

A Next.js (App Router) + PostgreSQL rewrite of the original PHP/MVC college
stock & inventory system (`amruthamohan03/stock`). This is the **working
foundation + core modules** pass: full schema, real-data migration path, auth,
RBAC, and the most-used modules. See [MIGRATION_NOTES.md](./MIGRATION_NOTES.md)
for what's ported vs. pending and how the two apps map to each other.

## Stack

Versions are the minimums in each `package.json`.

### Web app (this folder)

| Layer            | Technology |
| ---------------- | ---------- |
| Framework        | **Next.js 15.5** (App Router, Webpack) |
| UI library       | **React 19** |
| Language         | **TypeScript 5.7** |
| Styling          | **Tailwind CSS 4** with semantic colour tokens (dark by default, light toggle); Plus Jakarta Sans |
| Icons            | lucide-react |
| Database         | **PostgreSQL** |
| Database access  | **Drizzle ORM 0.36** on the postgres.js driver |
| Migrations       | drizzle-kit 0.28 (`drizzle/`) |
| Auth             | JWT sessions signed with `jose`: a cookie on the website, a bearer token from the phone |
| Passwords        | bcryptjs (accepts the old PHP app's `$2y$` hashes) |
| Email            | nodemailer |
| Scripts          | tsx (seed, MySQL data load, Google Sheet sync) |
| Process manager  | PM2 (`ecosystem.config.cjs`): the web server and the sheet-sync worker |

### Mobile app ([`mobile/`](./mobile/README.md))

| Layer            | Technology |
| ---------------- | ---------- |
| Framework        | **Expo SDK 58** |
| Runtime          | **React Native 0.88**, **React 19.3** |
| Language         | **TypeScript 6.0** |
| Navigation       | No router library: tab and screen state in `App.tsx` and `src/nav.ts` |
| Styling          | React Native styles, cyan theme (`src/ui.tsx`, `src/kit.tsx`) |
| Gradients        | expo-linear-gradient |
| Icons            | @expo/vector-icons (Ionicons) |
| Charts           | Drawn with plain views (`src/charts.tsx`), no chart library |
| Session storage  | expo-secure-store |
| Offline outbox   | @react-native-async-storage/async-storage |
| Files            | expo-file-system, expo-sharing, expo-intent-launcher (open in the phone's viewer) |
| Build settings   | expo-build-properties (plain HTTP to the PC on the LAN) |
| Linting          | ESLint 9 + eslint-config-expo |
| Build            | Local Gradle release build; package `in.gpcn.stock` |
| Android toolchain| NDK 27.1, build-tools 37.0.0, Android platform 37 |

### Google Sheet sync ([`sheet-relay/`](./sheet-relay/README.md))

| Layer   | Technology |
| ------- | ---------- |
| Relay   | Google Apps Script web app (`sheet-relay/Code.gs`) in front of a Google Sheet |
| Auth    | HMAC-signed relay tokens for phones, a shared key for the worker |
| Worker  | `npm run sheet:watch` (`scripts/sheet-sync.ts`): applies Sheet entries to Postgres and publishes stock levels back |

### How they connect

```
Phone (Expo app)
   ├─ on Wi-Fi or USB ─► Next.js API (/api/auth, /api/stock, /api/mobile/*)
   │                     └─► PostgreSQL
   └─ away from Wi-Fi ─► Google Apps Script relay ─► Google Sheet
                                         ▲
                    sheet-sync worker ───┘ (applies entries to Postgres,
                                            publishes stock levels back)
```

The phone and the website run the same queries (for example
`src/lib/stock-reports.ts` for the stock reports), so their figures always
match.

## Prerequisites

- Node.js 18.18+ (20+ recommended)
- A PostgreSQL 14+ database

## Setup

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
#   - set DATABASE_URL to your Postgres instance
#   - set AUTH_SECRET to a long random string (>= 32 chars)

# 3. Create the schema in your database
npm run db:push          # or: npm run db:generate && npm run db:migrate

# 4a. Quick start with a minimal seed (admin user + menu + a few masters)
npm run db:seed

#     ...OR...

# 4b. Bring your REAL data over from the MySQL dump
#     Put your dump (e.g. stock_db.sql) in the project root, then:
npm run db:convert -- ./stock_db.sql   # -> writes pg_seed.sql
npm run db:load                        # loads pg_seed.sql into Postgres
npm run db:seed                        # ensures menu/admin exist (idempotent)

# 5. Run
npm run dev
# open http://localhost:3000  →  redirected to /login
```

**Default login:** `supadmin` / _your existing production password_.
The original bcrypt hash is preserved, so current credentials keep working.
Don't know it? Set a fresh one: `AUTH_RESET_PASSWORD=newpass npm run db:seed`.

## Bringing your real data over

The original database is MariaDB. `scripts/mysql-to-pg.mjs` converts the dump's
`INSERT` statements into a PostgreSQL-loadable, data-only file:

- keeps only `INSERT INTO … ;` statements (multi-line aware)
- backtick identifiers → double-quoted identifiers
- MySQL backslash escapes → PostgreSQL standard-conforming strings
- `'0000-00-00'` → `NULL`
- wraps the load in a transaction with FK/trigger checks disabled
- resets identity sequences afterward so new inserts don't collide

Because the Drizzle schema mirrors the original table and column names exactly,
the converted `INSERT`s drop straight in.

## Project structure

```
src/
  db/
    schema.ts        # Drizzle schema — every table from the dump
    index.ts         # postgres.js + drizzle client
  lib/
    session.ts       # JWT session cookie helpers
    password.ts      # bcrypt verify (handles PHP's $2y$ hashes)
    auth-actions.ts  # login / logout server actions
    rbac.ts          # role → menu tree + permission checks
    masters-config.ts# generic CRUD whitelist per master
    menu-map.ts      # legacy PHP url → Next route
  components/        # sidebar, topbar, CRUD table, UI primitives
  app/
    login/           # login page + form
    (dashboard)/     # protected shell: dashboard, item, make, model,
                     #   department, provider, unit, indent, stock, …
    api/masters/[key]# generic REST CRUD for master tables
  middleware.ts      # session gate for all non-public routes
scripts/
  mysql-to-pg.mjs    # MySQL dump → Postgres data file
  load-sql.ts        # load a .sql file via postgres.js (no psql needed)
  seed.ts            # minimal idempotent seed
```

## Starting automatically when the PC turns on

The production build runs under PM2 (`ecosystem.config.cjs`): `stock-next` on
port 3000 and the `sheet-sync` worker. A Windows scheduled task,
**"GPCN Stock - start server"**, runs `pm2 resurrect` 30 seconds after the
`ADMIN` account signs in, which restarts whatever `pm2 save` last recorded.

After changing code, rebuild and restart:

```bash
npm run build
pm2 restart all
pm2 save          # only if you added or removed an app
```

Useful commands: `pm2 ls` (status), `pm2 logs stock-next` (logs),
`pm2 stop all` (stop until the next sign-in). Don't run `npm run dev` here
while PM2 is serving: both write to `.next`. Stop PM2 first
(`pm2 stop all`), then start it again afterwards. To turn auto-start off,
disable the task in Task Scheduler.

## Available scripts

| Script                | Purpose                                        |
| --------------------- | ---------------------------------------------- |
| `npm run dev`         | Start the dev server                           |
| `npm run build`       | Production build                               |
| `npm run typecheck`   | `tsc --noEmit`                                 |
| `npm run db:push`     | Sync Drizzle schema to the database            |
| `npm run db:generate` | Generate SQL migrations from the schema        |
| `npm run db:migrate`  | Apply generated migrations                     |
| `npm run db:studio`   | Open Drizzle Studio                            |
| `npm run db:convert`  | Convert a MySQL dump to `pg_seed.sql`          |
| `npm run db:load`     | Load `pg_seed.sql` into Postgres               |
| `npm run db:seed`     | Minimal idempotent seed                        |
