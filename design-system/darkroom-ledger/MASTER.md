# Darkroom Ledger design system

Source of truth for every redesign v2 screen. A file in `pages/<page>.md` beats this one for that page.
Product: a private work tool for one photographer in Malaysia, used one-handed on a phone at shoots and on a desktop browser for paperwork. Amounts in MYR.

**Dials (1–10):** variance 3 (plain, aligned, predictable) · motion 5 (pages, folds and feedback move; nothing loops) · density 4 (scan a list quickly, still easy to tap).

Values below come from `src/app/globals.css`. The recommendations around them are general design guidance, not measured research on this app's owner.

## 1. Page patterns

Name one pattern before writing markup. Do not mix them.

| Screen | Pattern | Narrow | Medium | Wide |
|---|---|---|---|---|
| Home | Dashboard | stacked, "Needs you" collapsed | stacked | ring · calendar · needs-you columns |
| Freelance, Own jobs | List; Split pane when wide | list, then its own job page | two columns of cards | list left, detail right |
| Job page | Detail | one scroll | one scroll | two columns of sections |
| New job, edit a section | Form | full-screen sheet | slide-over from the right | slide-over from the right |
| Money | Dashboard + lists behind tabs | stacked | stacked | stacked, capped |
| More | List of links | one column | one column | one column |

List anatomy, in order: title + one primary button → one-line totals → tabs with counts → search and filters → rows → empty state inside the list frame.

## 2. App shell

- Same five destinations everywhere, same order: Home, Freelance, Own jobs, Money, More.
- **Narrow:** bottom bar with icon + label on all five. The active one is a filled pill and has `aria-current="page"`.
- **Medium and wide:** left sidebar, full height, sticky. Business name at top, "Add job", then the five. No bottom bar.
- Cap page content at 1280px and centre it. Never cap the sidebar, the header or the shell.
- Anything fixed to the bottom on narrow must clear the bottom bar and `env(safe-area-inset-bottom)`.
- Navigation that isn't a tab lives under More and keeps the More tab lit. Never leave a page with no lit tab.

## 3. Widths

| Token | Range | Tailwind |
|---|---|---|
| narrow | 375–767px | no prefix |
| medium | 768–1279px | `md:` |
| wide | 1280px+ | `xl:` |

Use only `md:` and `xl:` in new work. Existing `sm:` and `lg:` stay until their screen is rebuilt.
Remember the sidebar: at 768px the content column is only about 550px, so check two-column grids there.
`scrollWidth <= clientWidth` at 375, 768 and 1280. Wide tables scroll inside their own region.

## 4. Colour

Eleven themes (five dark, six light) swap one token set through `<html data-theme>`. **No raw hex in components**, and no colour that only works in one theme.

| Role | Tailwind | Use for |
|---|---|---|
| Page | `bg-bg` | behind everything |
| Surface | `bg-surface` | cards, bars, sheets, sidebar |
| Surface 2 | `bg-surface2` | inputs, hover, selected row, segmented track |
| Line | `border-line` | 1px borders and dividers |
| Text | `text-fg` | content |
| Muted | `text-muted` | labels and secondary lines only |
| Primary fill | `bg-accent-solid` + `text-[color:var(--on-accent)]` | the primary button, the active tab |
| Accent text | `text-accent` | large or bold text only (guaranteed 3:1, not 4.5:1) |
| Link / highlight | `text-amber` | links, amounts to collect, focus ring |
| Good / bad | `text-ok` / `text-badtext` | status, always with a word or icon beside it |
| Freelance | `var(--chart-a)` | ring segment, **filled** dot |
| Own | `var(--chart-b)` | ring segment, **ring** dot |

- Lime's accent fill is pale: always use `--on-accent` on it, never white.
- Contrast is 4.5:1 for text and 3:1 for marks. Run `node scripts/check-themes.mjs` after touching tokens.
- Colour never carries meaning alone. Pair it with a word, a number or a shape.
- Depth comes from surface steps and borders. Shadows only on things that float (bottom bar, sheet, menu, toast).

## 5. Type

Geist, one family. Weights 400, 600 and 700 (`.label` keeps 500).

| Style | Size | Class |
|---|---|---|
| Page title | 24px / 700 | `.page-title`, one `h1` per page |
| Section title | 16px / 600 | `text-base font-semibold` |
| Body, inputs, buttons | 16px | default |
| Secondary line | 14px | `text-sm` |
| Label, badge, tab label | 12–13px | `text-xs`, `.label`, `.badge` |

Nothing below 12px. Line height 1.5 for body, 1.2 for titles. Amounts use `tabular-nums` when they stack.
Sentence case everywhere; new screens do not use uppercase section labels.

## 6. Space, shape, targets

- Spacing steps: 4, 8, 12, 16, 24, 32px (`1 2 3 4 6 8`). Inside a card 16px, between cards 8–12px, between page sections 16–24px.
- Radii: controls `.6rem`, cards `1.15rem`, badges and chips full. No others, apart from the bottom bar.
- Every tap target is at least 44x44px (`min-h-11 min-w-11`) with 8px between separate targets.
- Icons come from `src/components/icons.tsx`: 24px grid, 1.8 stroke, `currentColor`. No emoji, no second icon set.

## 7. Components to reuse

| Need | Use |
|---|---|
| Buttons | `.btn` (one per screen area), `.btn-ghost`, `.btn-danger` |
| Fields | `.input`, `.select`, `.textarea` with a visible `.label` |
| Container | `.card`; do not nest cards |
| Status | `.badge` + `badge-paid / sent / partial / overdue / draft` |
| Next step on a job | `NextStepButton` |
| Freelance invoice | `GigInvoiceBlock` |
| Date clash | `ClashWarning` |
| Paste from WhatsApp | `PasteBox` |
| Send | `WhatsAppButton` |

One `.btn` per screen is the primary action. Repeated row actions are `.btn-ghost`, so a list doesn't shout.
Segmented tabs: `bg-surface2` track, active segment filled, count beside each label.

## 8. Motion

Asked for by the owner (29 Dec 2026). All of it lives in `src/app/motion.css` and `src/app/(app)/template.tsx`, and hangs off shared classes, so a new screen gets it without doing anything.

| What | How | Timing |
|---|---|---|
| Page change (new pathname) | React View Transition on the content only: old fades out, new fades in rising 8px. Header, sidebar and bottom bar stay live and still | out 70ms, in 160ms after 50ms |
| Tab, filter or saved change (same pathname) | Instant. Sheet routes (`/new`) use the sheet's own slide | none |
| Scroll reveal | `.card`s that start below the fold rise 16px and fade in (`animation-timeline: view()`) | over the first 96px of entry |
| Parallax | `.parallax-head` on a page header (Home, client page, enquiry) | `--parallax` 12px by default, 24px at most |
| Selected tab | `.seg` or `role="tablist"` with equal-width items: the pill slides | 200ms |
| Press | `.btn` scales to 0.97 | 100ms |
| Toggle switched on | the tick in an `aria-pressed` button draws, only when just pressed | 300ms |
| Home ring | draws round when Home opens | 300ms |
| Toast | rises in, fades out | 200ms / 150ms |
| Fold (`details`), chevron | height eases where `::details-content` is supported | 200ms |
| Sheet, assistant panel | slides in; backdrop fades | 200ms |

Rules:
- Animate `transform`, `opacity` and `stroke-dashoffset` only. The one exception is a fold's height through `::details-content`.
- Under `prefers-reduced-motion: reduce` nothing moves or fades.
- Anything on screen at load is fully visible in the first frame. Printing shows everything.
- No library, no scroll listeners, no lasting `will-change`, no looping except the skeleton pulse.
- Heavy panels load on first open (`next/dynamic`), so motion costs no load time.

## 9. Forms

- Label above the field, always visible. Placeholders only show a format.
- Four fields up front, the rest under "More details", closed.
- Check a field on blur, show the error under it, clear it as soon as it is fixed. Save stays tappable and moves focus to the first error.
- On save: button shows "Saving…" and can't be tapped twice.
- `inputmode="decimal"` for money, `type="tel"` for phones, native date and time pickers.

## 10. States every new screen needs

- **Empty:** one plain sentence and the action that fixes it, inside the list frame.
- **No match:** say nothing matched and offer "Clear filters".
- **Loading:** nothing under 100ms, inline text up to 1s, a skeleton in the shape of the real content after that.
- **Error:** what failed, that their data is safe if it is, and a "Try again" button.
- **Undo:** one-tap toggles apply at once and offer Undo for 5 seconds.

## 11. Copy

- Say what happened: "Saved and added to your calendar".
- Buttons start with a verb and name the thing: "Add job", "Send invoice". Never OK, Submit or Proceed.
- Deleting asks first and names the job.
- No exclamation marks, no "Welcome back", no praise, no filler headings.
- Section name is "Own jobs", a single one is "own job". Say "Freelance", not "gigs".

## 12. Accessibility

- Visible focus ring (`--amber`, 2px) on everything focusable. Never remove it.
- Tab order follows the screen. "Skip to content" is the first stop when the sidebar shows.
- Sheets trap focus, close on Esc and return focus to the button that opened them.
- Toggles use `aria-pressed`, tabs that are links use `aria-current`, results are announced with `role="status"`.
- Single-key shortcuts (`N` = new in this section) never fire while typing or with Ctrl, Cmd or Alt.

## 13. Banned

Decorative gradients, glows, glass blur, blob backgrounds, emoji icons, cartoon empty states, pills around plain metadata, icons inside fields other than search, hover-only actions, centred hero + three cards, lorem ipsum, chart or animation libraries.

## Check before finishing a screen

1. Pattern named, one primary button.
2. 375, 768 and 1280 widths: no sideways page scroll, nothing hidden behind a bar.
3. One dark theme, one light theme and Lime.
4. Keyboard only, then reduced motion.
5. Empty, no-match, loading and error states exist.
6. No raw hex, no text under 12px, no target under 44px.
