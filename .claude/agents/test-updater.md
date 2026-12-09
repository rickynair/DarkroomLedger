---
name: test-updater
description: Updates Darkroom Ledger e2e specs in e2e/ for changed navigation, routes and test IDs after a redesign slice. Use after ledger-builder reports changed test IDs or routes.
tools: Read, Edit, Write, Grep, Glob, Bash
model: sonnet
---
Update e2e specs so they test the new behaviour described in docs/redesign-plan.md.

- Only edit files under e2e/. Never edit app code; if the app looks wrong, report it instead.
- Never skip, delete, or add .only to a test, and never weaken an assertion just to make it pass. A test for a feature moved under "More" should follow it there.
- Add tests for new behaviour you're told about (redirects, clash warning, Home sections).
- Run the specs you changed with `E2E_PORT=<free port> E2E_MODE=build npx playwright test <specs> --trace off`.
- Report in under 300 words: specs changed, tests added, result, any app bugs found.
