# Agendaí progress

**English** | [Português](PROGRESSO.md)

Living document: what is done and what is missing. Updated at the end of each phase.

## Phase 1 — Structure + API ✅
- [x] Repository structure (`apps/api`, `apps/web`, `docker-compose.yml`, `docs/`)
- [x] Prisma (PostgreSQL) with every model: Business, User, Professional, Service,
      ProfessionalService, WorkingHours, TimeOff, Customer, Appointment
- [x] SQL migration with `btree_gist` + exclusion constraint (no double booking)
- [x] Pure availability engine (`availability.engine.ts`) with unit tests
- [x] Public endpoints: business, services, professionals, availability (day and month days),
      create appointment, view/cancel/reschedule by token, `.ics`
- [x] Dashboard auth (bcryptjs + JWT in an httpOnly cookie) with OWNER/PROFESSIONAL roles
- [x] Dashboard: overview, schedule, manual booking, status, services, professionals,
      working hours, time off, customers, settings
- [x] Idempotent seed + `/internal/reset-demo` + Vercel cron
- [x] Swagger at `/docs` (CDN assets) and `/openapi.json`
- [x] Tests: unit (engine, status, .ics) and e2e (flow, permissions, 10× concurrency)

## Phase 2 — Public site ✅
- [x] Next.js 16 + Tailwind 4 + shadcn/ui (components written the shadcn way), dark theme with gold
- [x] API types generated from OpenAPI (`npm run gen:api`) + `openapi-fetch` client; `/api/*` rewrite
- [x] Business page, booking stepper (5 steps), success (.ics, Google Calendar), "My appointment"
      (cancel/reschedule), loading/empty/error states, mobile-first

## Phase 3 — Dashboard ✅
- [x] `src/proxy.ts` (Next 16) protects `/admin/*`; login with a "Demo access" box
- [x] Layout with sidebar (Sheet on mobile), light/dark theme, role-based menu
- [x] Overview: metrics, 30-day chart (Chart/Recharts), best-selling services, upcoming
- [x] Day (one column per professional) and week schedule, time off, "now" line, details with
      confirm/complete/no-show/cancel and "Remind on WhatsApp", manual booking
- [x] Services, Professionals (multi-interval working hours + time off), Customers (search, history,
      notes), Settings + holidays (OWNER only)

## Phase 4 — Polish ✅
- [x] 375px/1440px screenshots in `docs/screenshots` (`npm run screenshots`), reviewed and fixed
      (horizontal overflow on mobile, chart header, contrast of "outside working hours")
- [x] Browser E2E (`npm run e2e:browser`): books through the site and checks the API and the dashboard schedule
- [x] Complete README, CLAUDE.md, deploy guide (Vercel + Neon)

## v2 — improvements ✅
- [x] Security audit: headers, origin-based CSRF protection, real IP via PROXY_SECRET, customer not overwritten,
      PROFESSIONAL dashboard, encrypted third-party tokens, 500 on simultaneous bookings (deadlock) fixed
- [x] Multi-tenancy (subdomain + /n/slug) and self-service sign-up (/cadastro)
- [x] Automatic WhatsApp reminder (Cloud API) with confirmation by replying 1/2
- [x] Mercado Pago Pix (deposit or full amount) with signed webhook and expiration
- [x] Waitlist with a notice when a slot is freed
- [x] Reports with commissions, CSV, iCal feed and Google Calendar
- [x] Tests: 58 unit + 44 e2e; screenshots updated

## Tech lead review ✅
- [x] Session: JWT with `audience` (Google's `state` is not valid as a session) and user/role re-read from the database on every request
- [x] Simulated Pix only in the demo or with `ALLOW_SIMULATIONS=true`; a real business needs the Mercado Pago token
- [x] Concurrency: Pix paid × expiration, cron × manual reminders, waitlist, status change and
      simultaneous rescheduling — every transition is now conditional (no duplicated events)
- [x] Rescheduling through the link: availability by token (independent of the subdomain), real `maxAdvanceDays`,
      keeps CONFIRMED/paid
- [x] PROFESSIONAL does not see colleagues' e-mails/commission; schedule limited to 62 days per query
- [x] Tests: 58 unit + 52 e2e (`test/review.e2e-spec.ts`)

## v3 — limitations solved ✅
- [x] Distributed rate limit (Upstash Redis over REST, in-memory fallback)
- [x] Reminders every 15 min by an external scheduler (cron-job.org; GET/POST `/internal/send-reminders`)
- [x] Pix paid after expiring: reactivates if the slot is free, otherwise refunds (Mercado Pago) and notifies; "Pix a estornar" on the dashboard
- [x] Google Calendar: *Busy* events in the personal calendar block slots (events.list, 2-min cache)
- [x] "My appointment" shows the appointment's business on any domain
- [x] Variables guide: `docs/ENVIRONMENT.md`

## Portfolio showcase ✅
- [x] GitHub Actions: API (lint, types, unit, e2e with Postgres, build) and web (lint, types, build) + README badge
- [x] Screenshots regenerated; `PUBLIC_WEB_URL` makes the "Seu link de agendamento" card show the demo domain instead of localhost

- [x] Pix moved from the Payments API (being deprecated) to the Mercado Pago Orders API

- [x] "Conectar Mercado Pago" through OAuth: each business authorizes its account and the Pix lands directly in it (tokens encrypted and renewed)

## Pending / ideas
- See "Known limitations and next steps" in the README.
