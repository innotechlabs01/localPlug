<!-- SPECKIT START -->
For additional context about technologies to be used, project structure,
shell commands, and other important information, refer to the implementation plan:
specs/001-professional-landing-page/plan.md

For context about booking persistence, toast system, and UI polish, refer to:
specs/002-booking-persistence-mock/plan.md

For context about flight validation, 15-day date enforcement, and flight-based user tracking, refer to:
specs/003-flight-validation-tracking/plan.md

For context about Paddle payment integration, webhook-based payment confirmation, and payment record storage, refer to:
specs/004-stripe-payment-gateway/plan.md

For context about admin dashboard, order queue, team management, and i18n translations, refer to:
specs/005-admin-dashboard-i18n/plan.md

For context about fixing global i18n coverage, shared language state, and full-page translation, refer to:
specs/006-fix-i18n-global/plan.md

For context about replacing mock AI with real n8n AI responses, i18n audit, unified n8n business workflow, WhatsApp payment/driver/delivery notifications via Twilio, and full EN/ES locale coverage, refer to:
specs/008-ai-chat-enhancement/plan.md
For context about fixing global i18n coverage, shared language state, and full-page translation, refer to:
specs/006-fix-i18n-global/plan.md

For context about WhatsApp Evolution API integration, n8n workflows, AI agent with GPT-4o, admin takeover, and Docker deployment, refer to:
specs/009-whatsapp-evolution-api/SETUP-GUIDE.md
specs/009-whatsapp-evolution-api/QUICK-REFERENCE.md

For context about WhatsApp n8n communication implementation plan, data model, contracts, and quickstart, refer to:
specs/010-whatsapp-n8n-communication/plan.md
specs/010-whatsapp-n8n-communication/data-model.md
specs/010-whatsapp-n8n-communication/quickstart.md

For context about admin reservations implementation, refer to:
specs/011-admin-reservations-functionality/plan.md

For context about return date validation — return date min equals arrival date when return transport is checked, refer to:
specs/013-return-date-validation/plan.md

For context about diagnosing and fixing Evolution API QR connection failure, refer to:
specs/014-fix-evolution-qr-connection/plan.md

For context about aligning the admin UI with the HTML reference design, refer to:
specs/016-admin-ui-alignment/plan.md
specs/016-admin-ui-alignment/quickstart.md
specs/016-admin-ui-alignment/research.md

For context about n8n Docker volume naming and SQLITE_READONLY fixes, refer to:
specs/015-n8n-docker-volume-naming/plan.md

<!-- SPECKIT END -->

<!-- AGENT-STACK START -->
## Stack & verification (read before any work)

- **Stack**: Next.js 15 (App Router) + React 18 + TypeScript strict + Tailwind 3 · Clerk v7 (auth) · Polar (payments) · Turso/libSQL via `@lp/db` factory + Drizzle (optional) · Upstash Redis REST (rate limit) · Evolution API + n8n (WhatsApp) · Leaflet (maps) · Vitest + Testing Library.
- **Workspace**: pnpm workspaces + Turborepo. `packages/*` = auth, communication, config, db, domains, events, shared, types, validation. `apps/worker` = background worker. **This repo has no Go API** (the `apps/api` rules in the parent repo belong to MR Training, not here).
- **Commands**: `pnpm dev` · `pnpm build` (MUST be preceded by `rm -rf .next`, otherwise it fails with `PageNotFoundError`) · `pnpm test` (vitest) · `npx tsc --noEmit` · `pnpm lint`.
- **Verification gate**: `npx tsc --noEmit` + `pnpm build` + `npx vitest run` must pass before claiming done.
  - Pre-existing failures (NOT caused by your change, do not fix unless asked): `tests/app/api/chat/**` and `tests/app/auth/callback/**` — 11 tests.
  - **ESLint gap**: `pnpm lint` (`eslint .`) does **not** cover `app/**` — the flat config has no matching `files` entry, so app code is reported as "File ignored because no matching configuration was supplied". "Lint clean" only means `packages/**` and `docs/**` were linted.
- **Auth-gated routes** (`/admin`, `/driver`, `/hotel`) redirect to sign-in without a Clerk session: an automated browser cannot validate them. Use the logged-in browser (OpenCode `browse` MCP) or report the limitation honestly — never claim a check you did not run.
- **Antigravity CLI**: when another agent invokes this CLI as a second brain, default to read-only analysis, answer with verifiable file paths, and state clearly what you could not observe.
<!-- AGENT-STACK END -->
