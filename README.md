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
