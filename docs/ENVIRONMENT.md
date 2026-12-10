# Environment variables, step by step (Vercel)

**English** | [Português](VARIAVEIS.md)

Where to put them: Vercel → project → **Settings → Environment Variables** → *Add* (**Production** environment) → **Save** →
**Deployments → ⋯ → Redeploy**. Variables only take effect after a redeploy.

- **API** project: `agendai` (`https://agendai-five.vercel.app`)
- **Site** project: `agendai-glev` (`https://agendai-glev.vercel.app`)

Without the integration credentials (WhatsApp, Mercado Pago, Google), Pix is not simulated for a non-demo business in production unless `ALLOW_SIMULATIONS=true`: without a Mercado Pago token, online bookings that require a deposit or full payment are created without a Pix charge. Only the demo business simulates Pix. Do not set `ALLOW_SIMULATIONS=true` for a business that takes real payments.

---

## Already configured (base)

| Variable | Project | How to generate |
| --- | --- | --- |
| `DATABASE_URL` / `DIRECT_URL` | API | Neon → *Connection Details*: pooled (`-pooler`) and direct |
| `JWT_SECRET` | API | `openssl rand -base64 32` |
| `ENCRYPTION_KEY` | API | `openssl rand -base64 32` (do not change it later: stored tokens become unreadable) |
| `CRON_SECRET` | API | `openssl rand -hex 24` |
| `PROXY_SECRET` | API **and** site (same value) | `openssl rand -hex 24` |
| `WEB_ORIGIN` | API | Site URL |
| `PUBLIC_API_URL` | API | API URL |
| `API_URL` | site | API URL |

---

## 1. Distributed rate limit — Upstash Redis

`UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (API). The API also accepts `KV_REST_API_URL` / `KV_REST_API_TOKEN`.

1. Vercel → **agendai** (API) project → **Storage** tab → **Create Database** → **Upstash** (*Redis*).
2. **Free** plan; region **Washington, D.C. (us-east-1)** — the same as the API functions (`iad1`).
3. **Connect Project** → `agendai` → Production environments (and Preview, if you want).
4. Vercel creates the variables on its own. **Redeploy**.
5. Check: the `GET /business` response shows `X-RateLimit-Remaining` going down between calls,
   even when they come from different instances. If Redis goes down, the API falls back to the in-memory counter by itself.

## 2. Reminders every 15 minutes — cron-job.org

No new variable needed: it uses `CRON_SECRET`.

1. Create a free account at **cron-job.org** → **Create cronjob**.
2. **URL:** `https://agendai-five.vercel.app/internal/send-reminders` · **Method:** GET (POST also works).
3. **Execution schedule:** *Every 15 minutes*.
4. **Advanced → Headers → Add:** `Authorization` = `Bearer YOUR_CRON_SECRET` (the same value as in Vercel).
5. **Save** → **Test run**: it must return **200** with `{"sent":…,"failed":…,"expired":…}`.
   401 = different `CRON_SECRET`.
6. The daily Vercel cron stays as a safety net. Overlapping calls do not duplicate reminders.

## 3. Pix — Mercado Pago

**Platform (you, once):** `MP_CLIENT_ID`, `MP_CLIENT_SECRET` and `MP_WEBHOOK_SECRET` (API).
**Each business:** just clicks **Conectar Mercado Pago** in the dashboard and authorizes (OAuth) — the Pix lands in its own account.
Optional: `ALLOW_SIMULATIONS` (leave it unset). Do not use `MP_ACCESS_TOKEN` in a multi-tenant production: with it, every
business without a connected account would charge to the platform's account.

1. **mercadopago.com.br/developers** → **Your integrations** → **Create application**
   → solution **Checkout Transparente** → API type **Orders API** (the Payments API is being deprecated;
   Agendaí uses `/v1/orders`).
2. **Application details → Edit → Redirect URLs**: add
   `https://agendai-five.vercel.app/integrations/mercadopago/callback` and save.
3. **Production → Credentials** (enable the production environment if asked: industry, site `https://agendai-glev.vercel.app`) →
   copy **Client ID** → `MP_CLIENT_ID` and **Client Secret** → `MP_CLIENT_SECRET`.
4. **Webhook configuration** (**Production** tab; repeat in **Test** if you want):
   - URL: `https://agendai-five.vercel.app/webhooks/mercadopago`
   - Event: only **Order (Mercado Pago)** → **Save**
   - **Secret signature → Reveal** → copy → `MP_WEBHOOK_SECRET`.
   Notifications for **every** connected business arrive through this application, with this signature.
5. Redeploy the API. In each business's dashboard: **Configurações → Pagamento via Pix → Conectar Mercado Pago** →
   log in to Mercado Pago → **Authorize**. Then pick *Deposit* or *Full amount* and save the charge settings.
   The connected account needs a **Pix key** (Mercado Pago app → Pix → My keys).
6. Access lasts 180 days and is renewed automatically (refresh token) when less than 7 days are left.
7. **Advanced:** anyone with their own application can paste an Access Token under *Avançado: colar access token manualmente*.
   For tests, use your application's **test** Access Token there and book with a name starting with **APRO**
   (Mercado Pago approves it automatically).
8. Automatic refund (Pix paid after expiring with the slot taken) uses the business's token — no extra variable.
   If Mercado Pago refuses, the case shows up on the dashboard under **Pix a estornar**.

## 4. WhatsApp — Meta Cloud API

`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`,
`WHATSAPP_REMINDER_TEMPLATE`, `WHATSAPP_WAITLIST_TEMPLATE`, `WHATSAPP_TEMPLATE_LANG` (API).

1. **developers.facebook.com** → **My Apps → Create App** → use case *Other* → type **Business** →
   link your **business portfolio** (Business Manager).
2. In the app → **Add product → WhatsApp → Set up**.
3. **WhatsApp → API Setup**: add a **real number** (the test number only sends to up to 5 registered numbers)
   and copy the **Phone number ID** → `WHATSAPP_PHONE_NUMBER_ID`.
4. **Permanent token** → `WHATSAPP_TOKEN`:
   business.facebook.com → **Settings → Users → System users → Add** (Admin) →
   **Assign assets** (the app, full control) → **Generate new token** → app → expiration **Never** →
   permissions `whatsapp_business_messaging` and `whatsapp_business_management`.
5. **App secret** → `WHATSAPP_APP_SECRET`: in the app → **App settings → Basic → App secret → Show**.
6. **Verify token** → `WHATSAPP_VERIFY_TOKEN`: you make it up (e.g. `openssl rand -hex 16`).
7. Save the variables above in Vercel and **Redeploy before** the next step.
8. **WhatsApp → Configuration → Webhook → Edit**: URL `https://agendai-five.vercel.app/webhooks/whatsapp`,
   token = the same `WHATSAPP_VERIFY_TOKEN` → **Verify and save** → under *Webhook fields*, **subscribe to `messages`**.
9. **Templates** (WhatsApp Manager → **Message templates → Create**), category **Utility**, language **Portuguese (BR)**:
   - **Reminder** (e.g. `lembrete_agendamento`): body with 6 variables —
     `Olá, {{1}}! Lembrete do seu horário em {{2}}: {{3}} com {{4}}, {{5}} às {{6}}.` +
     **quick-reply** buttons `CONFIRMAR` and `CANCELAR`.
   - **Waitlist** (e.g. `vaga_fila_espera`): 5 variables —
     `Oi, {{1}}! Abriu um horário em {{2}} para {{3}} em {{4}}. Agende: {{5}}`.
   - Once approved (minutes to 24h): `WHATSAPP_REMINDER_TEMPLATE=lembrete_agendamento`,
     `WHATSAPP_WAITLIST_TEMPLATE=vaga_fila_espera`, `WHATSAPP_TEMPLATE_LANG=pt_BR`.
10. Redeploy. In the dashboard → **Mensagens**, the provider changes from *Simulated* to *WhatsApp*.

## 5. Google Calendar

`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (API).

1. **console.cloud.google.com** → project selector → **New project** ("Agendaí").
2. **APIs & Services → Library** → **Google Calendar API** → **Enable**.
3. **APIs & Services → OAuth consent screen** (Google Auth Platform): type **External**, name *Agendaí*,
   support e-mail; under **Data access**, add the scopes `openid`, `.../auth/userinfo.email` and
   `.../auth/calendar.events`. Under **Audience**, add the professionals as **test users**
   (up to 100). To open it to anyone, **Publish app** and go through Google's verification (sensitive scope).
4. **Credentials → Create credentials → OAuth client ID** → **Web application**:
   - Authorized redirect URI: `https://agendai-five.vercel.app/integrations/google/callback`
   - Copy **Client ID** → `GOOGLE_CLIENT_ID` and **Client secret** → `GOOGLE_CLIENT_SECRET`.
5. Redeploy. In the dashboard → **Profissionais** → *Conectar Google*. From then on, appointments go to the
   professional's calendar **and** their personal events (marked as *Busy*) block slots on the site.

## 6. Custom domain and subdomains (optional)

`ROOT_DOMAIN` (API) and `NEXT_PUBLIC_ROOT_DOMAIN` (site), same value.

1. Register the domain (e.g. `agendai.com.br` at **registro.br**).
2. **Site** project → **Settings → Domains** → add `agendai.com.br` and `*.agendai.com.br`.
   The wildcard requires **Vercel's nameservers**: at registro.br → *Change DNS servers* →
   `ns1.vercel-dns.com` and `ns2.vercel-dns.com` (propagation: up to a few hours).
3. (Optional) **API** project → domain `api.agendai.com.br`; update `PUBLIC_API_URL`, `API_URL` (site) and the
   webhook/redirect URLs in Mercado Pago, Meta and Google.
4. Variables: `ROOT_DOMAIN=agendai.com.br` (API), `NEXT_PUBLIC_ROOT_DOMAIN=agendai.com.br` (site) and
   `WEB_ORIGIN=https://agendai.com.br` (API). Redeploy both.
5. Each business lives at `https://SLUG.agendai.com.br`; the `/n/SLUG` link keeps working.
