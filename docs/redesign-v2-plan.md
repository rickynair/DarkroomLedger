# Darkroom Ledger redesign v2: Freelance and Own Jobs

Status: **approved by the owner on 28 Dec 2026.** Build on branch `claude/redesign-v2`.
Start a build session with: "Build Step N from docs/redesign-v2-plan.md".

Builds on what is live now (main `8039924`): Home "needs you" list, one Jobs list, Money, More, Add job with clash warning, WhatsApp send/chase, paste-from-WhatsApp, year-end pack.

## What the owner asked for

1. Simple, fewer taps.
2. Home shows this month's shoot count, Freelance + Own, as a graphic.
3. Separate Freelance and Own Jobs sections.
4. Freelance: one button → date, location, who hired me, payment → saved and synced to Google Calendar. Later, one tap each for Done, Photos given, Paid.
5. Freelance: create an invoice for a freelance shoot.
6. Own Jobs: easier navigation, creating and editing.
7. Use an anti-slop skill. 8. Use UI/UX Pro Max. 9. Keep token use low.
10. Works well in both the web (desktop browser) view and the mobile view.

## Ground rules

- Build on the working branch, test on the **demo**. A push to `main` deploys **prod** (and demo), so `main` only after the owner approves.
- Before any prod change: Neon backup branch `backup-before-redesign-v2`. Never delete Neon branches. Never change the prod password.
- Migrations add, never rewrite rows the owner entered.
- Old URLs keep working (`/jobs`, `/jobs/new`, `/gigs/*`, `/bookings/*`, Google Calendar event links).
- Nothing is deleted from the product; rarely used tools stay under More.

## New navigation (5 tabs)

```
[ Home ] [ Freelance ] [ Own jobs ] [ Money ] [ More ]
```
- Clients moves under More (it's reachable from every job form anyway: pick or add a client inline).
- Quotes live inside Own jobs (a quote belongs to a job). Money keeps income, owed, charts, year-end pack.
- `/jobs?kind=freelance` → `/freelance`, `/jobs?kind=own` → `/own`, `/jobs` → `/own` if the last section used was Own, else `/freelance`.

## Mobile and web views

Every screen is designed for both, using three widths only (VectorLab `viewports`):

| Token | Width | Who | Layout |
|---|---|---|---|
| narrow | 375–767px | phone | One column. Bottom tab bar (5 tabs). Forms open as a full-screen sheet. |
| medium | 768–1279px | tablet, small laptop | Left sidebar replaces the bottom bar. Lists show two columns of cards. Forms open as a slide-over from the right. |
| wide | 1280px+ | desktop browser | Sidebar + list + detail side by side. Page content capped at 1280px and centred; sidebar and header span the full width. |

Rules for both views:
- No sideways page scroll at 375px or 1280px (qa checks `scrollWidth <= clientWidth` at both).
- Every action works without hover. On desktop, hover can only add extras (e.g. a row highlight), never hide a button.
- Tap targets 44x44px on both; text never below 12px to make things fit.
- Same destinations everywhere: the bottom bar on phone and the sidebar on desktop hold the same 5 items, plus "+ Add job".
- Deep links work in both: `/freelance/48` opens the list with that job's detail pane on desktop, and the job page on phone.
- Keyboard on desktop: Tab order follows the screen, visible focus rings, Esc closes slide-overs, `N` opens "+ New" in the current section.

**Desktop sidebar (medium and wide):**
```
┌────────────┬──────────────────────────────────────────┐
│ ImageGNation│                                          │
│ [+ Add job] │            (page content)                │
│ ▸ Home      │                                          │
│ ▸ Freelance │                                          │
│ ▸ Own jobs  │                                          │
│ ▸ Money     │                                          │
│ ▸ More      │                                          │
└────────────┴──────────────────────────────────────────┘
```

## Home: this month at a glance

```
┌──────────────────────────────────┐
│ ‹  December 2026  ›              │
│        ╭───────╮                 │
│      ╭─┤  9    ├─╮   ● Freelance 5│
│      │ │ shoots│ │   ● Own       4│
│      ╰─┴───────┴─╯               │
│  M  T  W  T  F  S  S             │
│  .  .  ●  .  .  ●● ●   ← dots on │
│  ●  .  .  .  .  ●  .     shoot   │
│  ...                     days    │
├──────────────────────────────────┤
│ Next: Sat 13 Mar · Sai Foto · PM │
│ Needs you (3)                  › │
└──────────────────────────────────┘
          [ + Add job ]
```
- Ring chart: total in the middle; two segments, with numbers beside each so colour isn't the only signal.
- Month strip: one dot per shoot, two dot shapes (filled = Freelance, ring = Own) so it works in colour-blind and dark mode. Tap a day → that day's jobs.
- ‹ › to change month, one tap.
- "Needs you" collapses to one row with a count; tap opens the list (kept from today's Home).
- "+ Add job" asks one question: Freelance or Own? Then opens that section's form.
- Built with SVG, no chart library (small bundle, no layout shift). Design can be changed later.

**Home on desktop (wide):** ring chart and a full month calendar side by side; "Needs you" shown open as a column on the right instead of collapsed.
```
┌───────────────┬───────────────────────────┬──────────────┐
│  ring: 9      │  full month calendar      │ Needs you    │
│  Freelance 5  │  (job titles on each day, │ • INV-0125 … │
│  Own 4        │   click a job to open it) │ • Invoice …  │
│  Next: 13 Mar │                           │              │
└───────────────┴───────────────────────────┴──────────────┘
```

## Freelance section

```
┌──────────────────────────────────┐
│ Freelance            [ + New ]   │
│ To collect RM 3,200 · Dec RM 1,900│
│ (Upcoming) (Waiting) (Completed) │
├──────────────────────────────────┤
│ Sat 13 Mar · PM                  │
│ Sai Foto · Loon Sing Hall, Nilai │
│ RM 700                           │
│ [✓ Done] [◻ Photos] [◻ Paid] [Invoice]│
└──────────────────────────────────┘
```
**New job (one button, four fields):**
1. Date (+ optional AM/PM or start time)
2. Location
3. Who hired me (type to search past agencies like Sai Foto; new name creates the client)
4. Payment agreed (RM)

Save → job created → synced to Google Calendar in the Freelance colour (Banana) automatically → toast "Saved and added to your calendar". Role, notes, end time stay under "More details", collapsed. Paste-from-WhatsApp stays as a link in the form.

**After the shoot (one tap each, on the card, no edit page):**
- **Done**: marks the shoot as done.
- **Photos given**: sets photos handover to Complete.
- **Paid**: marks paid with today's date (tap the date to change it).
- Each tap is instant, with an undo toast for 5 seconds.
- Tabs: **Upcoming** (not done), **Waiting** (done but photos or payment outstanding), **Completed** (all three).

**Invoice:** "Invoice" on the card → invoice pre-filled from the job (agency, date, venue, amount) → one tap to create → Send via WhatsApp. If an agency has several unpaid jobs: "Invoice all 3 for Sai Foto" (uses the existing bulk invoicing).

**Freelance on desktop (wide):** list on the left, the selected job's detail on the right; Done / Photos / Paid / Invoice are buttons in the detail pane and also on each row. "+ New" opens a slide-over so the list stays visible. A compact table view ("Rows") is offered for scanning many jobs, scrolling inside its own area, never the page.
```
┌──────────────────────────┬──────────────────────────────┐
│ (Upcoming)(Waiting)(Done)│ Sai Foto Wedding  · RM 700   │
│ 13 Mar Sai Foto  RM700 ● │ Sat 13 Mar · 18:00–23:00     │
│ 14 Mar Sai Foto  RM600   │ Loon Sing Hall, Nilai        │
│ 9 May  Sai Foto  RM600   │ [Done] [Photos given] [Paid] │
│ …                        │ [Invoice]   Open in Calendar │
└──────────────────────────┴──────────────────────────────┘
```

**Data change (migration-author):** `freelance_gigs.done boolean not null default false`, `done_at date`. Additive; existing rows untouched. A past job with photos Complete and paid counts as Completed even if `done` is false, so nothing old needs editing.

## Own jobs section

```
┌──────────────────────────────────┐
│ Own jobs             [ + New ]   │
│ (Upcoming) (In progress) (Done)  │
│ 🔍 Search client or venue  [Dec ▾]│
├──────────────────────────────────┤
│ Sun 9 May · Wedding              │
│ Priya & Arun · Semenyih          │
│ RM 4,500 · RM 2,250 due          │
│ [ Send invoice → ]  ← next step  │
└──────────────────────────────────┘
```
**List:** three tabs by stage instead of six status filters: **Upcoming** (enquiry, confirmed), **In progress** (shot, editing, awaiting delivery or payment), **Done** (delivered and paid). One next-step button per card (kept from today). Search + month picker; category filter under a "Filter" button.

**New job (a short sheet, 4 fields):**
1. Client (search, or "New client": name + phone only)
2. Date and time
3. Venue
4. Package (from Services, fills the price) or a custom amount

Optional "Add a deposit" toggle (off by default). Save → synced to Google Calendar in the Own colour → lands on the job page.

**Job page (one scroll, edit one section at a time):**
```
 Priya & Arun · Wedding            [⋯]
 ── When & where ───────────── Edit
 Sun 9 May · 08:30 · Semenyih
 ── Money ──────────────────── Edit
 RM 4,500 · Deposit RM 2,250 paid ✓
 Balance RM 2,250 due 1 May  [Send invoice]
 ── Delivery ───────────────── Edit
 [◻ Photos delivered]  Gallery link …
 ── Notes ──────────────────── Edit
```
- "Edit" opens only that section inline; Save/Cancel right there. No more full-page form for a small change.
- Quote, invoices and receipts for the job sit in the Money section of the page.
- The ⋯ menu holds rare actions: duplicate, cancel job, delete (delete asks for confirmation naming the job).

**Own jobs on desktop (wide):** same split as Freelance: list left, job page right. The job page's sections sit in two columns (When & where + Delivery on the left, Money + Notes on the right). "+ New" opens a slide-over. On phone the job page is one scroll, as above.

## Design inspiration (21st.dev)

References found with the 21st.dev connector. **We take structure and behaviour only**: layout, what sits where, how it reacts. Colours, fonts and radii stay the app's own theme tokens. Decorative picks (snow, 3D, liquid tab bars, gradient buttons) were rejected under the anti-slop rules.

| Where | Reference | What we take |
|---|---|---|
| Home ring chart (**owner's pick**) | [Donut Chart](https://21st.dev/@ravikatiyar162/components/donut-chart) | Total in the centre; legend list below with a number on every row, so colour isn't the only signal |
| Home ring chart (alt) | [Earnings Donut Chart](https://21st.dev/@shadcnspace/components/chart-02) | Legend rows with amount beside each segment (for a later "earned this month" variant) |
| Home calendar (desktop) | [Calendar with Event Indicators](https://21st.dev/@cnippet-dev/components/v-calendar-10) | Month grid, dot under each shoot day, legend under the grid, ‹ › month arrows |
| Home calendar (phone) | [Mini Calendar](https://21st.dev/@hardik0110/components/mini-calendar) | One-week strip that expands to the month on tap |
| Freelance / Own tabs | [Run Inbox](https://21st.dev/@aadixc0de/components/run-inbox) | Segmented tabs with counts (Upcoming 4 · Waiting 2 · Completed 31); rows with a status mark, title, one-line detail |
| Desktop list + detail | [Support Inbox](https://21st.dev/@infiniterraetincelle/components/support-inbox) | List left with filter chips and search, selected item's detail right, status pill in the detail header |
| Desktop list + detail (alt) | [Email Application](https://21st.dev/@clevision/components/shadcn-studio-email-application-01) | Three-pane layout (sidebar, list, detail) at wide width |
| Desktop sidebar | [Sidebar](https://21st.dev/@wensity/components/sidebar) | Plain icon + label rows, count badge on a row, business name at top, collapse button |
| Desktop shell | [Dashboard Shell](https://21st.dev/@isaiahbjork/components/app-dashboard-shell) | Sidebar + page header + stat cards; sidebar spans full height, content capped |
| Phone bottom bar | [Bottom Nav Bar](https://21st.dev/@arunachalam/components/bottom-nav-bar) | Active tab shows icon + label in a pill; others icon + small label (we keep labels on all five) |
| Phone bottom bar (alt) | [Tab bar](https://21st.dev/@xevrion/components/xevrion-tab-bar) | Same idea in a dark theme, for the Lime/dark themes |
| Add / edit forms | [Adaptive Drawer](https://21st.dev/@erictsai83/components/ericts-adaptive-drawer) | Bottom sheet on phone, side panel on desktop, same form inside |

Rules for using them:
- No new dependencies: rebuild the pattern with the app's existing Tailwind tokens and components (no recharts, no framer-motion).
- `web-developer` may open a reference's preview for layout; copying code needs the owner's OK (it uses the 21st plan allowance).
- After building a screen, `web-developer` passes the changed files to the 21st `check` tool and fixes what applies.

## Design rules (UI/UX Pro Max + anti-slop)

**UI/UX Pro Max** (`ui-ux-pro-max:ui-ux-pro-max`) is loaded by `web-developer` before UI work. Step 0 saves the design system to `design-system/darkroom-ledger/MASTER.md`: page patterns, theme tokens (existing themes, no raw hex), type scale (16px base), spacing scale, motion level (subtle, respects reduced motion), dials: variance 3, motion 2, density 4.
Non-negotiables: 44px tap targets, visible labels, errors next to fields, contrast 4.5:1, bottom nav ≤ 5, no colour-only meaning, empty/loading/error states on every new screen.

**VectorLab UI/UX Skills** (installed): `web-developer` loads only the ones its slice needs: `anti-slop` always; `viewports` and `page-patterns` for new screens; `forms`, `labels`, `defaults` for forms; `surfaces` for slide-overs and inline edit; `empty-states`, `loaders`, `errors`, `verbs` for states and copy. `release-reviewer` runs `ux-audit` once per step group. Plus this project checklist:
- No decorative gradients, glows, glassmorphism or blob backgrounds.
- No emoji as icons (wireframe emoji above are placeholders; real UI uses the SVG icon set).
- Copy is plain and specific: "Saved and added to your calendar", not "Your job has been successfully created!". No "Welcome back", no filler headings, no exclamation marks.
- No generic stock layouts (centred hero + three feature cards); every element must carry real data or an action.
- One primary button per screen; consistent radii, spacing and type from MASTER.md.
- Real sample data in demo screens (fictional names, MYR amounts), never lorem ipsum.

## Build steps and agents

Main session (orchestrator, Opus) plans, talks to the owner, merges, deploys to demo, and is the only one allowed to touch prod, Neon, Vercel or Google.

| Step | Work | Agent | Model |
|---|---|---|---|
| 0 | Design system MASTER.md | orchestrator | Opus |
| 1 | `done` / `done_at` migration + demo data | migration-author | Opus |
| 2 | Nav (5 tabs), routes `/freelance`, `/own`, redirects | web-developer | Sonnet |
| 3 | Home: ring chart, month strip, Add job chooser | web-developer | Sonnet |
| 4 | Freelance list, 4-field form, Done/Photos/Paid toggles, invoice | web-developer | Sonnet |
| 5 | Own jobs list, 4-field sheet, sectioned job page | web-developer | Sonnet |
| 6 | Specs for steps 2–5, screenshots at 375px and 1280px | qa | Sonnet |
| 7 | Repeat full-suite runs after fixes | test-runner | Haiku |
| 8 | Review: bugs, data loss, redirects, `ux-audit`, anti-slop, UI/UX Pro Max | release-reviewer | Opus |
| 9 | Demo deploy, owner tests | orchestrator | — |
| 10 | After approval: backup branch → migration → merge to main (prod) | orchestrator | — |

Steps 3, 4 and 5 can run in parallel worktrees after step 2 (they touch different folders); `qa` follows each one. `ledger-builder` and `test-updater` are kept as spares but not used: `web-developer` and `qa` replace them.

## Token rules

- One fresh session per build step group (0–2, 3–5, 6–9), started from this file.
- Agents read only the files for their slice and return reports under 300 words, never logs or file dumps.
- `qa` runs only the specs it touched; the full suite (~400 tests) runs once per step group via `test-runner` on Haiku.
- Screenshots at scale 1 for checks; scale 2 only for images sent to the owner.
- Reuse existing code: `GigInvoiceBlock`, `NextStepButton`, `ClashWarning`, `PasteBox`, bulk invoicing, Google sync. No new dependencies.
- No AI calls inside the app (no running cost).

## Decisions (defaults the owner approved with the plan)

1. Clients sits under More; client pick/add stays inline in every job form.
2. Done, Photos given and Paid can be tapped in any order.
3. Anti-slop: VectorLab UI/UX Skills plugin is installed and used.
4. Demo data: at Step 9, run `db/demo-refresh.sql` on the **demo** database only (project `silent-morning-07747644`, branch `br-winter-leaf-b3mz77qb`). The owner approved this on 28 Dec 2026, knowing it deletes the demo's current jobs, clients, quotes, invoices, payments and expenses first. Never run it on prod.

## Progress

- Steps 0-2 done on 28 Dec 2026 (`f83e384`). The `done` / `done_at` migration is on the demo database, not on prod.
- For Step 4: past freelance jobs that are unpaid or still owe photos have `done = false`. They must not show under Upcoming; cover this with a spec.
- For Steps 3-5: "Add job" repeats on some desktop screens; the floating + can cover "Mark paid" on phones; Money chart labels are 9px (minimum is 12px).
- Steps 3-5 done on 29 Dec 2026, with specs. The three notes above are handled (past jobs go to Waiting; one Add job per screen; Money labels 12px).
- "Invoice all" makes one draft invoice per job: there was no bulk invoicing in the code, and an invoice links to one job. One combined invoice would need a schema change.
- Own jobs: the package chosen in the new-job form fills the price and category, and is kept as the first line of the notes ("Package: ..."). There is no package column.
- Steps 6-8 done on 29 Dec 2026. The + on Money, Clients and To-do now sits in the header, so it can't cover a button. The 21st `check` tool was run on the main Home, Freelance and Own jobs screens; its one warning (focus on the paid-date field) is intended.
- Release review: fixed removed payments still listed as receipts, Enter dropping a new client's name, an old tab wiping re-made shoot days, and unsaved section edits closing without asking. Full suite: 531 passed, 0 failed, 1 skipped (Chinese names in PDFs, also skipped on main).
- Before prod (Step 10): run `db/migrations/2026-12-v2.2-freelance-done.sql` **before** the code goes live, or Done and Invoice all fail.
- Known, not fixed: Undo overwrites a newer change made within its 5 seconds; a retry after a lost connection can add a second job (the message now says to check the list first). Also on main: sending a draft invoice for a job already marked paid clears the paid mark; two invoice requests at the same moment can make two invoices.
- Next: Step 9, demo deploy, waits for the owner.
