# CLAUDE.md — Agendaí

White-label online booking system (demo: "Barbearia Navalha de Ouro", fictional).
Two independent apps, no workspaces and no shared package — each one deploys on its own.

## Structure
- `apps/api` — Nest.js 12 (ESM), Prisma 6, PostgreSQL. Entrypoint `src/app.ts` (Vercel convention).
- `apps/web` — Next.js (App Router), Tailwind, shadcn/ui. Talks to the API through the `/api/*` rewrite.
- `docs/` — `PROGRESS.md` / `PROGRESSO.md` (status, EN / pt-BR), `ENVIRONMENT.md` / `VARIAVEIS.md` (variables guide), `screenshots/`.

## Commands (API, in `apps/api`)
- `npm run start:dev` — API at http://localhost:3001 (reads `.env`). Swagger: `/docs`.
- `npm test` — unit tests (Vitest). `npm run test:e2e` — e2e on the `agendai_test` database (it is recreated!).
- `npm run lint` (type-aware oxlint) · `npm run typecheck` · `npm run build`.
- `npx prisma migrate dev` · `npm run db:seed` (recreates the demo) · `npm run openapi` (generates `openapi.json`).

## Commands (web, in `apps/web`)
- `npm run dev` — site at http://localhost:3000 (needs the API; `API_URL` in `.env.local`).
- `npm run lint` · `npm run typecheck` · `npm run build`.
- `npm run gen:api` — regenerates `src/lib/api/schema.d.ts` from OpenAPI (run it after changing API DTOs and commit the file).
- `npm run screenshots` / `npm run e2e:browser` — puppeteer-core with `CHROME_PATH` (API + web running).

## Web — things to watch (Next 16)
- Middleware is called `src/proxy.ts`. `cacheComponents` is on: do not read `Date.now()`/`new Date()` while prerendering
  components (use it inside client-loaded data, effects or `useNow`); `useSearchParams`/`useParams` in client components
  need a `<Suspense>` on the page.
- shadcn/ui components live in `src/components/ui` (written by hand; the registry is not reachable from this machine).
- Theme through tokens in `src/app/globals.css` (`--gold`, `--primary`...). Dates/currency through `src/lib/format.ts` (pt-BR, business time zone).
- React Compiler: avoid `form.watch()` (use `useWatch`) and manual `useMemo` with unstable dependencies.
- Data through TanStack Query (`src/hooks/use-public.ts`, `src/hooks/use-admin.ts`) + `unwrap()` from `src/lib/api/client.ts`.

## v2 modules (API)
- `src/messaging` — WhatsApp Cloud API (`WhatsAppClient`, simulated without a token), reminders, webhook `/webhooks/whatsapp`.
- `src/payments` — Mercado Pago Pix through the **Orders API** (`/v1/orders`, `MercadoPagoClient`), status `PENDING_PAYMENT`,
  webhook `/webhooks/mercadopago` (type=order). On expiry/cancellation the order is cancelled on MP.
  Each business connects its account through OAuth (`MercadoPagoOAuthService`, `MP_CLIENT_ID/SECRET`); `PaymentsService.tokenFor`
  renews the token when close to expiring. `toSettings` (`src/admin/settings.mapper.ts`) never returns tokens.
- `src/waitlist` — waitlist; `src/reports` — reports/CSV; `src/calendar` — iCal feed and Google OAuth.
- `AppointmentEvents` (`src/appointments/appointment-events.ts`): create/cancel/reschedule emit events; the waitlist,
  Pix and Google register as listeners. Use `AppointmentsService.cancel/confirm` (never update the status directly).
- Multi-tenancy: public routes read the `x-business-slug` header (`@TenantSlug()`); the Next proxy (`src/proxy.ts`)
  fills it from the subdomain or from the cookie set by the `/n/slug` link.
- Third-party secrets are always encrypted with `encryptSecret` (`src/common/crypto.ts`) and never returned in responses.
- Rate limit: `RateLimitGuard` uses Upstash (REST) if `UPSTASH_REDIS_REST_*`/`KV_REST_API_*` exist, otherwise memory.
- Google busy times: `GoogleBusyService` registers itself in `AvailabilityService` (`setExternalBusyProvider`); the dashboard (`relaxed`) ignores it.
- Pix paid after expiring: `PaymentsService.markPaid` reactivates (`AppointmentsService.reactivate`) or refunds (`refund`).
- `docs/ENVIRONMENT.md`: step-by-step guide for every Vercel variable.
- External integrations have a simulated mode without credentials; in e2e tests, override the client (`createTestApp(b => b.overrideProvider(...))`).

## Conventions
- Relative imports with the `.js` suffix (ESM/nodenext). Strict TypeScript.
- Dates: everything in UTC in the database (`timestamptz`); rules in the business time zone (`Business.timezone`).
  Use the helpers in `src/availability/availability.engine.ts` (`toLocalDate`, `localMinuteToInstant`, `localDayRange`).
- The availability engine is PURE (no Prisma, receives `now`). A new schedule rule → a unit test on it.
- Double booking is blocked by the `Appointment_no_overlap` exclusion constraint (SQL migration);
  the service turns the error into a 409 (`isOverlapViolation`). Do not remove the migration.
- Routes have no prefix. Public ones in `src/public`, dashboard in `src/admin` (`@AdminController` + `@Roles`).
  PROFESSIONAL only sees/changes their own schedule — always filter by `user.professionalId`.
- DTOs with class-validator + `@ApiProperty` (the web generates types from OpenAPI; keep responses typed).
- User-facing error messages and texts are in pt-BR; code, comments and docs are in English (except the Portuguese side of each bilingual pair, e.g. `README.pt-BR.md`, `docs/PROGRESSO.md`, `docs/VARIAVEIS.md`).
- Comments follow Better Comments tags: `// *` explanation, `// !` warning/hard constraint, `// ?` the why / workaround, `// TODO`.
- Tests: Vitest (Jest-compatible API; the Nest 12 default).

## Git
- Small commits with English Conventional Commit messages (`feat: …`, `fix: …`, `docs: …`). Update `docs/PROGRESS.md` (and `docs/PROGRESSO.md`) when finishing stages.
- READMEs and guides are bilingual: `README.md` (EN) and `README.pt-BR.md`, `docs/PROGRESS.md`/`PROGRESSO.md`, `docs/ENVIRONMENT.md`/`VARIAVEIS.md`. Keep each pair in sync.
