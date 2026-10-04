# Darkroom Ledger
_Where your business develops._

Invoice & quotation app for a Malaysian photography business (RM). Next.js + Neon Postgres, deployed on Vercel.

## Setup
1. `cp .env.example .env.local` and fill in `DATABASE_URL` (Neon), `AUTH_SECRET`, `OWNER_EMAIL`, `OWNER_PASSWORD`.
2. `npm install`
3. `npm run db:migrate` (creates tables, default terms, owner login)
4. `npm run dev`

## Tests
`npm run test:e2e` (Playwright)

## Ask Darkroom (assistant)

A plain-language assistant (the "Ask" button) that prepares quotes, invoices, payments and clients from requests like
"invoice Arun & Priya for the Gold wedding package on 12 Dec". It is built to be safe by design:

- The model can only read data and *propose* actions. Proposals are stored in `assistant_proposals` and nothing is written
  until the owner taps Confirm. Documents are always saved as drafts; the server re-validates the stored proposal at confirm time.
- Limits: 1000 characters per request, 30 requests per user per hour (`assistant_usage`), proposals expire after 1 hour.
- Setup: set `ANTHROPIC_API_KEY` (see `.env.example`), run `npm run db:migrate` (adds the v1.7 tables). Optional: `ASSISTANT_MODEL`,
  `ASSISTANT_FALLBACKS=off`. `ASSISTANT_MOCK=1` swaps in a deterministic mock (used by tests, no key needed).
- Tests: `npx tsx scripts/assistant-test.ts` (needs the local DB; uses a fake Anthropic client).
