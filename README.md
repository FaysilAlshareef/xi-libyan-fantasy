# XI Libyan Fantasy

League, cup and super-cup site for the XI Libyan Fantasy community, built on the official
Fantasy Premier League (FPL) API. Visitors see every gameweek, results, live scores and standings;
admins manage teams, managers, competitions, stages, fixtures and deductions.

## How scoring works

- **Team score** for a gameweek = sum of its active managers' FPL points − their transfer hits (−4…) − score deductions.
- **Live scores** for the current gameweek are calculated from FPL's live player stats (FPL's own entry total lags behind),
  including automatic substitutions and the vice-captain fallback. They refresh at most every 2 minutes, when someone visits.
- **Final scores** come from each manager's official FPL history once FPL marks the gameweek as `data_checked`.
  A daily job (22:00 UTC) re-pulls every finished gameweek to catch corrections.
- **Chips:** each stage has a switch for Bench Boost and Triple Captain. It's on by default for group stages and off by default
  for knockouts, where the score is recalculated as if the chip wasn't played.
- **Table:** win 3, draw 1, loss 0 (configurable per competition). If exactly two teams are level on points, head-to-head decides.
  If three or more are level, total fantasy points (GF) decides.
- **Knockouts:** single- or two-legged ties, decided on aggregate. Level ties wait for a committee decision in the admin.
  A tie's sides can be **qualifiers** that fill in automatically, e.g. `Group A · 12th`, `Winner · Cup Final` or the league champion.
  That covers the play-out (12th/13th of both groups), the cup play-off, R16→Final and the Super Cup.
- **Transfer-hit limits** (`src/lib/hits.ts`): a team may take 16 points of hits per gameweek (12 in rounds 29 and 30 of a
  league group stage). Above that, automatically: league tables lose 9 points, then 15, and the third offence removes the team
  once an admin confirms it; a cup group match is lost; in a knockout the team is out. Admins can cancel a violation in **Deductions**.
- **Suggestions page** (`src/lib/suggest-core.ts`, `/suggestions`): captain and transfer ideas for a manager against the next
  opponent, from public FPL data only (squads as of the last deadline). Points estimates are a guide; changes are made on FPL.
- **Removed team:** leaves every table, and its matches stop counting. **Removed manager:** stops counting from a chosen gameweek,
  so earlier results don't change.

## Languages

Arabic (right-to-left) is the default; visitors and admins switch with the **EN / ع** button, and the choice is remembered.
- UI text lives in `src/lib/i18n.ts` (`en` defines the keys, `ar` must provide all of them; TypeScript flags any missing one).
- Data names have an Arabic field (teams, competitions, stages, groups, rounds, ties, table zones), editable in the admin.
  When it's empty the English name is shown.
- Team codes (MID, ARS) and numbers stay Latin, as on the league graphics. Arabic text uses the Cairo font.
- The activity log stores actions as keys, so each admin reads them in their own language. Details are written in
  the language of the admin who made the change.

## Seasons

Every FPL season has its own competitions, managers, results and FPL points (teams/clubs are shared).
**Admin → المواسم (Seasons)** (main admin) starts a new season — optionally copying the competition
structure, group placements, knockout rules and managers — and switches the current season.
Visitors can browse past seasons with the season picker in the header. FPL stops serving last season's
weekly points once a new season starts, so archived seasons live only in this database and the CSV backup.

## Backup / restore (CSV in the repo)

```bash
npm run data:export            # database → data/*.csv (one file per table, exact ids)
npm run data:import -- --yes   # data/*.csv → database (replaces league data; admins untouched)
```

Commit the `data/` folder after important changes and at the end of every season. Export → import → export
produces identical files. Admins can also download each table from **Admin → النسخ الاحتياطي (Backup)**.
A fresh install: `npm run db:push`, then `npm run data:import -- --yes`, then create the main admin at `/admin/login`.

## Stack (all free tiers)

| Piece | Service |
| --- | --- |
| App (Next.js 16, server-rendered) | **Vercel** Hobby |
| Database (SQLite) | **Turso** free: 5 GB, plenty for this site |
| Daily re-sync | Vercel Cron (1/day on Hobby) |
| Admin auth | Admin accounts in the database (scrypt-hashed passwords) + signed session cookie |

## Local development

```bash
npm install
cp .env.example .env.local      # ADMIN_PASSWORD = setup key for the first admin; leave TURSO_* empty for ./local.db
npm run db:push                 # create tables
npm run data:import -- --yes    # load the league data from data/*.csv
npm run dev                     # http://localhost:3000, admin at /admin (create the main admin on first visit)
```

## Deploy

1. **Database:** install the Turso CLI, then:
   ```bash
   turso db create xi-fantasy
   turso db show xi-fantasy --url        # -> TURSO_DATABASE_URL
   turso db tokens create xi-fantasy     # -> TURSO_AUTH_TOKEN
   TURSO_DATABASE_URL=... TURSO_AUTH_TOKEN=... npm run db:push                  # create the tables
   TURSO_DATABASE_URL=... TURSO_AUTH_TOKEN=... npm run data:import -- --yes     # load data/*.csv (teams, fixtures, results…)
   ```
2. **Vercel:** push this repo to GitHub, import it in Vercel, and add the environment variables
   `ADMIN_PASSWORD`, `SESSION_SECRET`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `CRON_SECRET`.
   The cron in `vercel.json` calls `/api/cron/sync` daily at 22:00 UTC (midnight in Libya), and Vercel sends `CRON_SECRET` automatically.
3. Open `/admin/login`. On first run it asks for the **setup key** (`ADMIN_PASSWORD`) and creates the **main admin**
   (admin accounts are never in the CSV backup). The league data is already there from step 1.

## Admins

- **Main admin** (owner): everything, plus **Admins** page: add admins, change roles, reset passwords, disable or remove admins.
  There is always at least one main admin.
- **Admin**: manages teams, competitions, matches, deductions and sync.
- **My account** (click your name in the sidebar): change display name and password. A password change or reset,
  and disabling an account, sign that admin out on every device.
- **Activity log**: every change records who did it, when and what (e.g. "−4 pts in GW7 for MID: late lineup").
  Entries remain after an admin is removed.

## Setting up a season in the admin

1. **Teams & managers:** add each team (short code + optional logo URL) and its 3 managers by FPL ID or FPL link.
2. **Competitions:** create *Primary League*, *Secondary League*, *Cup*, *Super Cup*.
3. **Stages:** add stages in order. For example, Primary: `Group Stage` (groups) → `Play-out` → `Round of 16` → `Quarter-finals` → `Semi-finals` → `Final`.
   - Group stage: add groups, tick their teams, then **Generate fixtures** (legs, first GW, gameweeks to skip). Set the table zones.
   - Knockout: add 1 leg (single match, e.g. the Final in GW38) or 2 legs (home & away), then add ties with teams or qualifiers.
4. **Deductions:** score (fantasy points in a GW) or table (league points).

## Project layout

```
src/db/schema.ts        tables
src/lib/fpl.ts          FPL client + live scoring engine (auto-subs, captaincy, chip stripping)
src/lib/sync.ts         final/live sync, freshness check, daily job
src/lib/engine.ts       fixture score recompute + qualifier resolution
src/lib/standings.ts    table + tie-break rules, knockout aggregates
src/lib/world.ts        in-memory snapshot used by all pages
src/app/(public)        visitor pages
src/app/admin           dashboard + server actions
scripts/seed.ts         demo data
```
