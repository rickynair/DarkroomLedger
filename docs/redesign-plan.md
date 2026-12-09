# Darkroom Ledger redesign plan

Handover note for the simplification redesign. A new session can start from this file:
"Start Stage N from docs/redesign-plan.md".

## Ground rules (apply to every stage and every agent)

- Build and test on the **demo** first (Vercel `prj_UZRtt5KZIk5Md6tHkPJNbJGEVmXD`, Neon `silent-morning-07747644`).
- **Prod** (Vercel `prj_QKRtI2b7J7HJ7FKi2MbNbzZ48jzX`, Neon `steep-leaf-31013087` / `br-old-snow-az81riso`) changes only after the owner approves, and only after a Neon backup branch `backup-before-<change>` is created.
- **Pushing to `main` auto-deploys prod and demo on Vercel.** Stage work stays on the working branch; demo testing uses a direct demo deploy. Merge to `main` only after the owner approves the stage for prod.
- Never delete Neon branches. Never change the prod user password.
- Do not overwrite data the owner edited in the app (e.g. paid/unpaid status) — migrations add, never rewrite user rows.
- Nothing is deleted from the product: unused features move under **More**.
- Old URLs redirect to the new ones (bookmarks and Google Calendar event links must keep working).
- Read `node_modules/next/dist/docs/` for the area being changed before writing Next.js code (AGENTS.md).
- Never commit `tsconfig.json`. Free ports with `fuser -k PORT/tcp`.

## Stage 1 — Simplify and fix what's broken

1. **Four tabs:** Home · Jobs · Money · Clients. Jobs = bookings + gigs. Money = earnings + invoices + quotes. Services, Settings and rarely used tools go under a **More** menu. Redirects from `/bookings`, `/gigs`, `/earnings`, `/invoices`, `/quotes`.
2. **One Jobs list:** own and freelance together, date order, All / Own / Freelance switch, one status label per row (Upcoming, To invoice, Awaiting payment, Paid).
3. **Short "Add job" form:** Who, When, Where, How much, plus an Own/Freelance toggle; everything else under collapsed "More details". **Clash warning** when the date already has a job (item 2).
4. **Home = "needs you" list** (item 3): Google-disconnected banner with Reconnect (item 1), next shoot, overdue invoices, finished jobs not invoiced, new enquiries, one-line month total, "all clear" state.
5. **Faster Home** (item 9): replace the five invoice scans with one query; fix the backup route running concurrent queries on one pg client.
6. **Tuck away, don't delete:** to-dos, client notes, special dates, tags, Board view, expenses → More.
7. **Settings:** Business details, Google Calendar, Backups; everything else under Advanced.

Done when: e2e suite green, phone-width screenshots checked for changed screens, demo deployed, owner has the link.

## Stage 2 — Fewer taps to get paid

1. One next-step button per job: Create invoice → Send → Chase → Mark paid.
2. WhatsApp send and chase with pre-written message and invoice link (item 4).
3. Ask for a missing phone number only when sending needs it (item 7).
4. Email alert for new enquiries via Resend (item 8). **Blocked on the owner creating a Resend account.**

## Stage 3 — Faster entry and year-end

1. Paste a WhatsApp message to pre-fill the job form (item 6). Rule-based parser, **no AI call at runtime** (no per-use cost). If AI parsing is ever added, it uses `claude-haiku-5-5`.
2. Year-end pack for the accountant: one button in Money, zip of invoices, receipts and an income summary (item 10).
3. Deposit / balance schedule for own jobs, under More details, off by default (item 5).

## Owner-only actions

- Reconnect Google Calendar (Settings → Google Calendar); then verify the 5 Sai Foto 2027 events (gigs 44–48) are not duplicated.
- Move the Google OAuth app out of Testing mode so the connection stops expiring every 7 days.
- Create a Resend account (Stage 2).

---

## Agents and model guardrails

The main session is the **orchestrator**. It decides, talks to the owner, and is the **only** thing allowed to deploy, touch prod, or run Neon/Vercel/Google tools. Agents do bounded work and return a short report, so their long output (test logs, file dumps) never fills the main conversation.

Rule of thumb for model choice:

| Model | Use for | Why |
|---|---|---|
| **Haiku** | Mechanical, read-only or rule-following work: searching code, running tests and summarising, renames | Cheapest and fastest; no judgement needed |
| **Sonnet** | Writing and fixing code to a clear spec: features, test updates | Good code quality at moderate cost; the default for building |
| **Opus** | Judgement calls where a mistake is expensive: design, DB migrations, final review before deploy | Highest reasoning; used rarely and briefly |

The model is pinned in each agent's `model:` frontmatter in `.claude/agents/`. **An agent's model must not be overridden upward** when it is launched; downgrading (e.g. Sonnet → Haiku for a trivial edit) is allowed.

### Project agents (`.claude/agents/`)

| Agent | Model | Job | Tools | Never |
|---|---|---|---|---|
| `ledger-builder` | sonnet | Implements one feature slice from this plan (UI, routes, queries) and runs only the related specs | Read, Edit, Write, Grep, Glob, Bash | Deploy, push, touch `.env*`, run Neon/Vercel/Google tools, edit `db/schema.sql` |
| `test-runner` | haiku | Runs the Playwright suite (or named specs) and returns pass/fail counts plus each failure's spec, test name and first error lines | Bash, Read, Grep | Edit any file |
| `test-updater` | sonnet | Updates e2e specs for changed nav, routes and test IDs; never weakens an assertion to make it pass | Read, Edit, Write, Grep, Glob, Bash | Skip, delete or `.only` tests; edit app code |
| `migration-author` | opus | Writes idempotent SQL for schema changes (`db/schema.sql` alters, demo data) plus a rollback note | Read, Write, Edit, Grep, Glob | Run SQL against any database; rewrite existing user rows |
| `release-reviewer` | opus | Read-only review of the stage's diff before the demo deploy: bugs, broken redirects, data-loss risk, mobile layout | Read, Grep, Glob, Bash (git diff / log only) | Edit files |

### Built-in agents

| Agent | Model to pass | Use for |
|---|---|---|
| `Explore` | haiku | Locating code ("where is the Home invoice query?") before a builder starts |
| `Plan` | opus | Only if a stage needs redesign mid-way; not needed for the steps above |
| `web-fetch` | (fixed) | Reading external docs: Resend API, Google OAuth publishing steps, Next.js upgrade notes |

### Which agents each stage uses

| Step | Agents |
|---|---|
| Stage 1.1 tabs + redirects | Explore (haiku) → ledger-builder (sonnet) |
| Stage 1.2–1.3 Jobs list + form + clash | ledger-builder (sonnet) |
| Stage 1.4–1.5 Home + query consolidation | ledger-builder (sonnet) |
| Stage 1.6–1.7 More menu + Settings | ledger-builder (sonnet) |
| Stage 1 tests | test-updater (sonnet) → test-runner (haiku) |
| Stage 1 sign-off | release-reviewer (opus) → orchestrator deploys to demo |
| Stage 2 WhatsApp + next-step button | ledger-builder (sonnet) |
| Stage 2 enquiry email | web-fetch (Resend docs) → ledger-builder (sonnet) |
| Stage 3 deposit schedule (new columns) | migration-author (opus) → ledger-builder (sonnet) |
| Stage 3 WhatsApp paste parser | ledger-builder (sonnet) |
| Stage 3 year-end pack | ledger-builder (sonnet) |
| Every stage, prod release | Orchestrator only: backup branch → migration → deploy, after owner approval |

### Running agents in parallel

- Builders run in parallel only on slices that don't share files (e.g. Settings and the More menu can run alongside the Jobs form; Home and Jobs both touch status logic, so they run one after the other).
- Builders use `isolation: worktree` when running in parallel; the orchestrator merges.
- Only one `test-runner` at a time (one local Postgres, one port).

### Token-saving rules

- Agents return a summary under ~300 words, never full logs or file dumps.
- Builders run only the specs for their slice; the full suite runs once per stage via `test-runner`.
- Screenshots at `deviceScaleFactor: 1` for checks; 2 only for images shown to the owner.
- One fresh session per stage, started from this file.
