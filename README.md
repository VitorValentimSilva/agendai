# Agendaí — white-label online booking

**English** | [Português](README.pt-BR.md)

[![CI](https://github.com/VitorValentimSilva/agendai/actions/workflows/ci.yml/badge.svg)](https://github.com/VitorValentimSilva/agendai/actions/workflows/ci.yml)

> **Fictional portfolio project.** The business, staff and customers in the demo are made up.

> A complete booking system for barbershops, salons, clinics and studios.
> The demo is set up for a **fictional** barbershop: **Barbearia Navalha de Ouro** (Campinas, Brazil).
> The user interface is in Brazilian Portuguese.

**Demo:** https://agendai-glev.vercel.app · **Dashboard:** https://agendai-glev.vercel.app/admin · **Create your own schedule:** https://agendai-glev.vercel.app/cadastro · **API (Swagger):** https://agendai-five.vercel.app/docs

| Demo access | E-mail | Password |
| --- | --- | --- |
| Owner (full access) | `demo@agendai.app` | `demo1234` |
| Barber (own schedule only) | `barbeiro@agendai.app` | `demo1234` |

The demo data is recreated every day by a cron job (dates are always relative to "today").

<p align="center">
  <img src="docs/screenshots/01-negocio-1440.png" alt="Business page" width="72%" />
  <img src="docs/screenshots/01-negocio-375.png" alt="Business page on mobile" width="20%" />
</p>

## Contents
- [Features](#features)
- [Screenshots](#screenshots)
- [Architecture](#architecture)
- [Stack](#stack)
- [Technical decisions](#technical-decisions)
- [Running locally](#running-locally)
- [Environment variables](#environment-variables)
- [Tests](#tests)
- [Deploying to Vercel + Neon](#deploying-to-vercel--neon)
- [Repository layout](#repository-layout)
- [Known limitations and next steps](#known-limitations-and-next-steps)

## Features

### For customers (public site)
- Business page: address, opening hours with an "open now" badge, WhatsApp, services with price and duration, team.
- 5-step booking with an animated stepper: **service → professional (or "anyone") → date and time → details → confirmation**.
  - Calendar with unavailable days disabled; time slots grouped into morning/afternoon/evening.
  - WhatsApp field with mask and validation; optional e-mail.
- Success screen with a **readable code** (e.g. `K7Q-4MZ`), **Add to Google Calendar**, **Download .ics** and a personal link to manage the booking.
- **My appointment** (link with a secret token): view, **reschedule** and **cancel**, following the cancellation policy.
- **Pix at checkout** (deposit or full amount, via Mercado Pago): QR code, copy and paste, countdown and automatic
  confirmation; the slot is held until the Pix expires.
- **Waitlist**: on a fully booked day the customer leaves their WhatsApp and is notified when someone cancels, with a direct booking link.
- **WhatsApp reminder**: the customer replies **1** to confirm or **2** to cancel.
- Loading (skeleton), empty and error states; mobile-first; respects "reduce motion".

### Multi-tenant and self-service sign-up
- **/cadastro**: any business creates its own schedule in 2 minutes (barbershop, salon, clinic or studio), with sample
  services and working hours, and the owner already logged in to the dashboard.
- Each business has its own link: a **subdomain** (`navalha.yourdomain.com`, with `ROOT_DOMAIN`) or **`/n/slug`** (works on any domain).
  The site and the dashboard are white-label (name, segment and texts come from the business).

### For the business (dashboard at `/admin`)
- E-mail and password login (httpOnly cookie) with **OWNER** (everything) and **PROFESSIONAL** (own schedule only) roles.
- **Dashboard:** today's and this week's appointments, expected and actual revenue for the month, cancellation and no-show rates, best-selling services, a 30-day chart and upcoming appointments.
- **Schedule** by day (one column per professional, blocks positioned by time, time off and a "now" line) and by week.
  Details with **confirm / complete / no-show / cancel** actions and **"Remind on WhatsApp"** (ready-made `wa.me` message).
- Manual **new appointment** (walk-in/phone).
- **Services**, **Professionals** (working hours with several intervals per day, time off and **commission %**), **Customers** (search, history, notes) and **Settings** (business data, rules, holidays, **reminders** and **Pix**).
- **Messages**: automatic reminders (cron) or on demand, history of sends/replies and a reply simulator in the demo.
- **Waitlist**: who is waiting, who was notified and who booked.
- **Reports**: revenue, commissions per professional, average ticket, no-shows and services in the period; **CSV export** (pt-BR Excel).
- **External calendar**: secret **iCal** link per professional and real-time **Google Calendar** sync (OAuth).
- Light/dark theme; the sidebar becomes a Sheet on mobile.

### Business rules (the core)
- Available slots take into account: the professional's working hours (split shifts included), service duration, slot interval,
  time off (of the professional or the whole business), existing appointments (except cancelled ones), minimum notice,
  days-ahead limit and past times — all in the **business time zone**.
- **"Any professional"**: shows the union of the slots; on confirmation it picks the free one with the **fewest appointments that day**.
- **No double booking**, not even with simultaneous requests: enforced by the database (exclusion constraint) → friendly **409** response.
- Status changes follow rules (a future appointment cannot be completed or marked as a no-show; cancelled/completed are final).

## Screenshots

| | Mobile (375px) | Desktop (1440px) |
| --- | --- | --- |
| Business page | <img src="docs/screenshots/01-negocio-375.png" width="180" /> | <img src="docs/screenshots/01-negocio-1440.png" width="480" /> |
| Step 1 — service | <img src="docs/screenshots/02-agendar-etapa-1-375.png" width="180" /> | <img src="docs/screenshots/02-agendar-etapa-1-1440.png" width="480" /> |
| Step 2 — professional | <img src="docs/screenshots/03-agendar-etapa-2-375.png" width="180" /> | <img src="docs/screenshots/03-agendar-etapa-2-1440.png" width="480" /> |
| Step 3 — date and time | <img src="docs/screenshots/04-agendar-etapa-3-375.png" width="180" /> | <img src="docs/screenshots/04-agendar-etapa-3-1440.png" width="480" /> |
| Step 4 — details | <img src="docs/screenshots/05-agendar-etapa-4-375.png" width="180" /> | <img src="docs/screenshots/05-agendar-etapa-4-1440.png" width="480" /> |
| Step 5 — confirmation | <img src="docs/screenshots/06-agendar-etapa-5-375.png" width="180" /> | <img src="docs/screenshots/06-agendar-etapa-5-1440.png" width="480" /> |
| Success | <img src="docs/screenshots/07-sucesso-375.png" width="180" /> | <img src="docs/screenshots/07-sucesso-1440.png" width="480" /> |
| Dashboard login | <img src="docs/screenshots/08-login-375.png" width="180" /> | <img src="docs/screenshots/08-login-1440.png" width="480" /> |
| Dashboard | <img src="docs/screenshots/09-dashboard-375.png" width="180" /> | <img src="docs/screenshots/09-dashboard-1440.png" width="480" /> |
| Schedule (day) | <img src="docs/screenshots/10-agenda-dia-375.png" width="180" /> | <img src="docs/screenshots/10-agenda-dia-1440.png" width="480" /> |
| Services | <img src="docs/screenshots/11-servicos-375.png" width="180" /> | <img src="docs/screenshots/11-servicos-1440.png" width="480" /> |
| Reports and commissions | <img src="docs/screenshots/12-relatorios-375.png" width="180" /> | <img src="docs/screenshots/12-relatorios-1440.png" width="480" /> |
| Messages (WhatsApp) | <img src="docs/screenshots/13-mensagens-375.png" width="180" /> | <img src="docs/screenshots/13-mensagens-1440.png" width="480" /> |
| Waitlist | <img src="docs/screenshots/14-fila-de-espera-375.png" width="180" /> | <img src="docs/screenshots/14-fila-de-espera-1440.png" width="480" /> |
| Settings (Pix and reminders) | <img src="docs/screenshots/15-configuracoes-375.png" width="180" /> | <img src="docs/screenshots/15-configuracoes-1440.png" width="480" /> |
| Pix at checkout | <img src="docs/screenshots/16-pix-375.png" width="180" /> | <img src="docs/screenshots/16-pix-1440.png" width="480" /> |
| Self-service sign-up | <img src="docs/screenshots/17-cadastro-375.png" width="180" /> | <img src="docs/screenshots/17-cadastro-1440.png" width="480" /> |

The screenshots are generated automatically with `npm run screenshots` (see [Tests](#tests)).

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    C[Customer / Owner]
  end
  subgraph Vercel["Vercel — web project"]
    N["Next.js 16<br/>App Router + proxy.ts"]
  end
  subgraph Vercel2["Vercel — api project"]
    A["Nest.js 12<br/>(serverless function)"]
    CR(["Daily cron<br/>/internal/reset-demo"])
  end
  DB[("PostgreSQL (Neon)<br/>btree_gist + exclusion constraint")]

  C -- "pages + /api/*" --> N
  N -- "rewrite /api/:path* → API_URL<br/>(httpOnly cookie stays on the site domain)" --> A
  A -- Prisma --> DB
  CR -- "Authorization: Bearer CRON_SECRET" --> A
  A -. "openapi.json → openapi-typescript" .-> N
```

- The browser **only talks to Next**. `/api/*` is rewritten to the API, so the session cookie is first-party and there is no CORS.
- The API is **stateless** (JWT in an httpOnly cookie), ready to run as a serverless function.
- The web app **does not import API code**: the types come from OpenAPI (`npm run gen:api`) and the generated file is committed.

## Stack

| Layer | Technologies |
| --- | --- |
| API | Nest.js 12 (ESM), Prisma 6, PostgreSQL 16, class-validator, @nestjs/swagger, custom rate limit (Upstash Redis over REST or in memory), JWT (@nestjs/jwt), bcryptjs, date-fns + @date-fns/tz |
| Web | Next.js 16 (App Router), React 19, Tailwind CSS 4, shadcn/ui (Radix), lucide-react, Motion, TanStack Query, react-hook-form + zod, Recharts (shadcn Chart), sonner, next-themes, openapi-fetch |
| Tests | Vitest (unit + e2e with supertest and a real Postgres), puppeteer-core (browser E2E and screenshots) |
| Infra | Vercel (2 projects + cron), Neon (Postgres), Docker Compose for development |

## Technical decisions

- **Exclusion constraint instead of "check before insert".** Checking availability and then inserting has a race condition:
  two simultaneous requests both pass the check. The migration creates
  `EXCLUDE USING gist ("professionalId" WITH =, tstzrange("startsAt","endsAt",'[)') WITH &&) WHERE (status <> 'CANCELED')`
  (`btree_gist` extension). The database is the source of truth; the service turns the violation (`23P01`) into a **409** with a friendly
  message and, for "any professional", tries the next free candidate. An e2e test fires **10 simultaneous bookings** and checks that only 1 succeeds.
- **Pure availability engine** (`apps/api/src/availability/availability.engine.ts`): it receives working hours, busy periods, rules and `now`,
  with no database and no global clock. That makes the hard cases (split shifts, time zones, day boundaries, minimum notice) easy to test.
- **UTC in the database, rules in the business time zone.** Everything is `timestamptz`; working hours are local "minutes since 00:00"
  converted with `@date-fns/tz` (`TZDate`). The time zone is a field of the business (`America/Sao_Paulo` by default).
- **httpOnly cookie + Next rewrite.** Avoids tokens in `localStorage` and cross-domain cookie problems. `SameSite=Lax`, `Secure` in production.
  Next's `proxy.ts` only does an optimistic check; the API is the one that validates the JWT.
- **Management token + short code.** The customer manages the booking with a random 192-bit token (personal link);
  the short code (no ambiguous characters) is for human conversation.
- **Price frozen on the appointment** (`priceCents`), so reports do not change when the service price changes.
- **Soft delete**: services/professionals with history are deactivated instead of deleted.
- **Front-end types generated from OpenAPI** (no shared package): each app deploys on its own, and Swagger is the contract.
- **Swagger with CDN assets**: in a serverless function the static files of `swagger-ui-dist` are not served; the `/docs` route returns HTML that loads CSS/JS from jsDelivr and reads `/openapi.json`.
- **Vitest instead of Jest**: Nest 12 is ESM-only and ships with Vitest (Jest-compatible API: `describe/it/expect`).
- **Prisma 6**: keeps `url`/`directUrl` in `schema.prisma` (required by the project and by Neon with a pooler).
- **shadcn/ui components live in the repository** (the shadcn way: the code is yours). Theming uses CSS tokens — changing the palette for another client means editing `globals.css`.

## Running locally

Requirements: **Node 22**, **npm** and **Docker** (or a local PostgreSQL 16).

```bash
docker compose up -d
```

```bash
cd apps/api && cp .env.example .env && npm install
```

```bash
npx prisma migrate deploy && npm run db:seed
```

```bash
npm run start:dev
```

API at http://localhost:3001 · Swagger at http://localhost:3001/docs · `GET /health` → `ok`.

In another terminal:

```bash
cd apps/web && cp .env.example .env.local && npm install
```

```bash
npm run dev
```

Site at http://localhost:3000 · Dashboard at http://localhost:3000/admin.

Other useful commands:

| App | Command | What it does |
| --- | --- | --- |
| api | `npm run db:seed` | Recreates the demo data (only deletes the demo business) |
| api | `npm run openapi` | Generates `openapi.json` without a database |
| web | `npm run gen:api` | Generates `src/lib/api/schema.d.ts` from the running API (or from `../api/openapi.json`) |
| web | `npm run screenshots` | Generates the screenshots in `docs/screenshots` (API + web running, `CHROME_PATH`) |
| web | `npm run e2e:browser` | Books through the browser and checks the dashboard |

## Environment variables

> Step-by-step guide on **how to get each one** (Upstash, cron-job.org, Mercado Pago, WhatsApp, Google, custom domain):
> [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md).

### `apps/api/.env`

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | yes | Postgres. On Neon, the **pooled** URL (with `-pooler`) |
| `DIRECT_URL` | yes | Postgres without the pooler (used by `prisma migrate`) |
| `JWT_SECRET` | yes (production) | Session JWT secret (`openssl rand -base64 32`) |
| `WEB_ORIGIN` | yes | Site URL (CORS and `.ics` links) |
| `CRON_SECRET` | yes | Protects `/internal/*` (Vercel sends it in the cron) |
| `PUBLIC_API_URL` | yes | Public API URL (iCal feed, Mercado Pago webhook, Google callback) |
| `PROXY_SECRET` | yes | **Same value on the site.** Authenticates the real client IP forwarded by the proxy (rate limit) |
| `ENCRYPTION_KEY` | yes (production) | 32 bytes in base64 (`openssl rand -base64 32`) — encrypts the Mercado Pago and Google tokens |
| `ROOT_DOMAIN` | no | Root domain for per-business subdomains (e.g. `agendai.com.br`) |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | no | WhatsApp Cloud API. Without them, reminders run in **simulated mode** |
| `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` | no | Meta webhook validation (`/webhooks/whatsapp`) |
| `WHATSAPP_REMINDER_TEMPLATE`, `WHATSAPP_WAITLIST_TEMPLATE` | no | Approved templates (messages outside the 24h window) |
| `MP_ACCESS_TOKEN` | no | Platform Mercado Pago token (each business can also save its own). Without a token, Pix is **simulated** |
| `ALLOW_SIMULATIONS` | no | `true` enables simulated Pix for any business. Default: only outside production; in production, only the demo simulates |
| `MP_CLIENT_ID`, `MP_CLIENT_SECRET` | no | OAuth of the platform application: **Conectar Mercado Pago** button for each business (redirect `PUBLIC_API_URL/integrations/mercadopago/callback`) |
| `MP_WEBHOOK_SECRET` | no | Mercado Pago notifications key (validates `x-signature`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | no | Google Calendar OAuth (redirect: `PUBLIC_API_URL/integrations/google/callback`) |
| `PORT` | no | Local port (default 3001) |
| `BUSINESS_SLUG` | no | Business served by the public routes (default `navalha-de-ouro`) |
| `THROTTLE_LIMIT` / `BOOKING_THROTTLE_LIMIT` | no | Per-minute limits per IP (default 60 / 10) |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | no | Distributed rate limit (Upstash Redis; also accepts `KV_REST_API_*`). Without them, an in-memory counter |
| `TEST_DATABASE_URL` | no | e2e test database (default: local `agendai_test`) |

### `apps/web/.env.local`

| Variable | Required | Description |
| --- | --- | --- |
| `API_URL` | yes | API URL (default `http://localhost:3001`) — used by the `/api/*` rewrite |
| `PROXY_SECRET` | yes | Same value as the API |
| `NEXT_PUBLIC_ROOT_DOMAIN` | no | Same value as the API's `ROOT_DOMAIN` (per-business subdomains) |
| `OPENAPI_URL` | no | Source for `npm run gen:api` |
| `CHROME_PATH` / `WEB_URL` | no | For `npm run screenshots` and `npm run e2e:browser` |

## Tests

```bash
cd apps/api && npm run lint && npm test && npm run test:e2e && npm run build
```

- **Unit** (`npm test`): availability engine (split shifts, time off, a service that does not fit at the end of the day,
  minimum notice, days-ahead limit, time zones, day boundaries, "any professional"), status rules/cancellation policy and `.ics`.
  Also: Pix rules and the Mercado Pago signature, WhatsApp reply parsing, report/commissions,
  CSV (escaping and formula injection protection), encryption, allowed origins and rate limiting.
- **E2E** (`npm run test:e2e`, real Postgres in the `agendai_test` database, recreated on every run):
  book → dashboard → cancel through the link; rescheduling; cancellation policy; OWNER × PROFESSIONAL permissions;
  reset protected by `CRON_SECRET`; **10 simultaneous bookings of the same slot → 1 × 201 and 9 × 409** (plus 3 rounds with
  "any professional"); multi-tenancy and sign-up; CSRF and headers; reminders, simulated reply and signed Meta webhook;
  Pix (deposit, expiration, giving up, Mercado Pago with a signed webhook); waitlist; reports, CSV, iCal feed and Google.

```bash
cd apps/web && npm run lint && npm run build
```

```bash
CHROME_PATH=/usr/bin/google-chrome npm run e2e:browser
```

## Deploying to Vercel + Neon

There are **two Vercel projects** pointing to the same repository (one for `apps/api`, another for `apps/web`).

1. **Database (Neon)**
   1. Create a project at [neon.tech](https://neon.tech) (a nearby region, e.g. São Paulo).
   2. In *Connection Details*, copy the **pooled** URL (host with `-pooler`) → `DATABASE_URL`
      and the **direct** URL → `DIRECT_URL`. Keep `?sslmode=require`; on the pooled one add `&pgbouncer=true&connect_timeout=15`.
   3. There is no need to create the `btree_gist` extension by hand: the migration does it.

2. **API (`agendai-api` project)**
   1. Vercel → *Add New Project* → import the repository → **Root Directory: `apps/api`**.
      The **NestJS** preset and the build command are pinned in `apps/api/vercel.json` (entrypoint `src/app.ts`),
      so no build settings need to be configured in the dashboard.
   2. Variables: `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `CRON_SECRET` and `WEB_ORIGIN` (can be temporary; fix it in step 4).
   3. Deploy. The `vercel-build` script runs `prisma generate && prisma migrate deploy && nest build` and seeds the demo **only if the database is empty**.
   4. Check `https://YOUR-API.vercel.app/health` (→ `ok`) and `/docs`.
   5. The crons in `apps/api/vercel.json` call `GET /internal/reset-demo` (6am UTC) and `GET /internal/send-reminders` (12pm UTC = 9am in Brasília);
      Vercel sends `Authorization: Bearer $CRON_SECRET` automatically. On the Hobby plan crons run daily, so the
      "X hours before" reminders are triggered every 15 min by a free external scheduler (**cron-job.org**) calling
      `/internal/send-reminders` with the same header — see [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md#2-reminders-every-15-minutes--cron-joborg).
   6. **Real integrations (optional)** — without them everything runs in simulated mode:
      - **WhatsApp (Meta for Developers → WhatsApp → Configuration):** webhook `https://YOUR-API/webhooks/whatsapp`,
        verify token = `WHATSAPP_VERIFY_TOKEN`, subscribe to the `messages` field. Create a reminder template (6 variables: name, business,
        service, professional, date, time + quick-reply buttons) and a waitlist template (5 variables).
      - **Mercado Pago (Your integrations → Webhooks):** URL `https://YOUR-API/webhooks/mercadopago`, event *Order (Mercado Pago)* (Checkout Transparente via the **Orders API**);
        copy the secret signature into `MP_WEBHOOK_SECRET`. Each business connects its own account in Configurações → Pagamento via Pix → **Conectar Mercado Pago** (OAuth; register the redirect URL `https://YOUR-API/integrations/mercadopago/callback` in the application).
      - **Google Cloud (APIs & Services):** enable the Google Calendar API and create a "Web application" OAuth client with the
        redirect `https://YOUR-API/integrations/google/callback`.

   > **Common issue — every API route returns `404 NOT_FOUND`:** the project was created with another Framework Preset
   > (e.g. Vite) or without Root Directory `apps/api`. The build passes, but Vercel only publishes static
   > files and no Nest function. Check Root Directory = `apps/api` and Framework Preset = **NestJS**
   > (`vercel.json` already forces it) and *Redeploy*.

3. **Web (`agendai-web` project)**
   1. New project with the same repository → **Root Directory: `apps/web`** (Next.js is detected).
   2. Variables: `API_URL=https://YOUR-API.vercel.app` and `PROXY_SECRET` (the same as the API).
   3. In **Settings → Deployment Protection**, keep Vercel Authentication on **Preview** only in both projects
      (otherwise the site cannot call the API and visitors see the Vercel login screen).
   4. Deploy.

4. **Connect both ends:** in the API project, set `WEB_ORIGIN=https://YOUR-WEB.vercel.app` and *Redeploy*.

> Tip: with your own domain, use `booking.yourdomain.com` for the web app and `api.yourdomain.com` for the API.

## Repository layout

```
apps/
  api/                    Nest.js (deploys on its own)
    prisma/               schema + migrations (including the exclusion constraint)
    src/
      availability/       availability engine (pure) + service
      appointments/       creation, token, status, .ics
      public/  admin/     public and dashboard controllers
      auth/               login, cookie, role guard
      demo/               fictional data, seed and seed-if-empty
      app.ts              entrypoint (Vercel convention)
    test/                 e2e (flow, permissions, concurrency)
  web/                    Next.js (deploys on its own)
    src/app/(public)      customer site
    src/app/admin         dashboard
    src/components/ui     shadcn/ui components
    src/lib/api           typed client + schema generated from OpenAPI
    scripts/              gen:api, screenshots and browser E2E
docs/
  PROGRESS.md · PROGRESSO.md (pt-BR)  ENVIRONMENT.md · VARIAVEIS.md (pt-BR)  screenshots/
docker-compose.yml
```

## Known limitations and next steps

**Limitations**
- WhatsApp messages started by the business outside the 24h window require templates approved by Meta
  (the reactivated/refunded Pix notice is free text: without a template it may not arrive outside the window).
- Google blocks slots based on *Busy* events in the personal calendar (2-minute cache); the dashboard (manual booking)
  does not check Google — the owner decides the extra bookings.
- Manual booking respects working hours and time off (no "squeezing in" outside working hours).
- Without Upstash configured (or if it goes down), the rate limit is per instance again.

**Solved in v3**
- Distributed rate limit with Upstash Redis (in-memory fallback).
- Reminders every 15 min via cron-job.org (the daily Vercel cron stays as a safety net).
- Pix paid after expiring: reactivates the appointment if the slot is still free; otherwise refunds it through Mercado Pago and notifies the
  customer. A refused refund shows up in the dashboard under "Pix a estornar".
- Personal events in Google Calendar block slots on the site.
- The "my appointment" page shows the appointment's business on any domain.

**Suggested next improvements**
1. Plans and recurring billing for businesses (SaaS), with per-plan limits.
2. Automatic deposit refund when cancelling within the policy.
3. Post-appointment reviews and a loyalty program.
4. Queues for bulk sends (e.g. Upstash QStash).
