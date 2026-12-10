/** Central, typed access to the environment variables. */
function required(name: string, fallbackForDev?: string): string {
  const value = process.env[name];
  if (value && value.length > 0) return value;
  if (process.env.NODE_ENV !== 'production' && fallbackForDev !== undefined) return fallbackForDev;
  throw new Error(`Variável de ambiente obrigatória ausente: ${name}`);
}

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  const n = raw ? Number.parseInt(raw, 10) : Number.NaN;
  return Number.isFinite(n) ? n : fallback;
}

export const env = {
  get isProduction() {
    return process.env.NODE_ENV === 'production';
  },
  get port() {
    return int('PORT', 3001);
  },
  get jwtSecret() {
    return required('JWT_SECRET', 'dev-only-insecure-secret-change-me');
  },
  get webOrigin() {
    return process.env.WEB_ORIGIN ?? 'http://localhost:3000';
  },
  get cronSecret() {
    return process.env.CRON_SECRET ?? '';
  },
  /** Slug of the business served by the public routes (white-label install = 1 business). */
  get businessSlug() {
    return process.env.BUSINESS_SLUG ?? 'navalha-de-ouro';
  },
  /** Secret shared with the Next proxy to forward the real client IP. */
  get proxySecret() {
    return process.env.PROXY_SECRET ?? '';
  },
  /** Root domain for subdomains (e.g. agendai.com.br → navalha.agendai.com.br). Optional. */
  get rootDomain() {
    return (process.env.ROOT_DOMAIN ?? '').trim().toLowerCase().replace(/^\./, '');
  },
  /** Public URL of the API (used in webhooks and in the Google OAuth). */
  get publicApiUrl() {
    return (process.env.PUBLIC_API_URL ?? `http://localhost:${int('PORT', 3001)}`).replace(/\/$/, '');
  },
  /** Key that encrypts third-party tokens (32 bytes in base64). In development, derived from JWT_SECRET. */
  get encryptionKey() {
    return process.env.ENCRYPTION_KEY ?? '';
  },
  // * ---------- WhatsApp Cloud API (Meta) — without a token, simulated mode ----------
  get whatsappToken() {
    return process.env.WHATSAPP_TOKEN ?? '';
  },
  get whatsappPhoneNumberId() {
    return process.env.WHATSAPP_PHONE_NUMBER_ID ?? '';
  },
  /** Meta app secret: validates the X-Hub-Signature-256 webhook signature. */
  get whatsappAppSecret() {
    return process.env.WHATSAPP_APP_SECRET ?? '';
  },
  /** Token you choose for the initial webhook verification with Meta. */
  get whatsappVerifyToken() {
    return process.env.WHATSAPP_VERIFY_TOKEN ?? '';
  },
  /** Approved templates (business-initiated messages outside the 24h window require a template). */
  get whatsappReminderTemplate() {
    return process.env.WHATSAPP_REMINDER_TEMPLATE ?? '';
  },
  get whatsappWaitlistTemplate() {
    return process.env.WHATSAPP_WAITLIST_TEMPLATE ?? '';
  },
  get whatsappTemplateLang() {
    return process.env.WHATSAPP_TEMPLATE_LANG ?? 'pt_BR';
  },
  get whatsappApiVersion() {
    return process.env.WHATSAPP_API_VERSION ?? 'v21.0';
  },
  // * ---------- Mercado Pago (Pix) — without a token, simulated mode ----------
  /** Default platform token (each business can set its own in the dashboard). */
  get mpAccessToken() {
    return process.env.MP_ACCESS_TOKEN ?? '';
  },
  /** OAuth of the platform application (per-business "Conectar Mercado Pago"). */
  get mpClientId() {
    return process.env.MP_CLIENT_ID ?? '';
  },
  get mpClientSecret() {
    return process.env.MP_CLIENT_SECRET ?? '';
  },
  get mpOAuthEnabled() {
    return Boolean(process.env.MP_CLIENT_ID && process.env.MP_CLIENT_SECRET);
  },
  /** Mercado Pago notifications (Webhooks) secret key, to validate x-signature. */
  get mpWebhookSecret() {
    return process.env.MP_WEBHOOK_SECRET ?? '';
  },
  // * ---------- Google Calendar (OAuth) — without credentials, sync is disabled ----------
  get googleClientId() {
    return process.env.GOOGLE_CLIENT_ID ?? '';
  },
  get googleClientSecret() {
    return process.env.GOOGLE_CLIENT_SECRET ?? '';
  },
  /**
   * Allows simulated integrations (Pix "simulate payment", etc.). Default: yes outside production.
   * In production, only the demo business uses simulation, unless ALLOW_SIMULATIONS=true.
   */
  get allowSimulations() {
    const raw = process.env.ALLOW_SIMULATIONS;
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    return process.env.NODE_ENV !== 'production';
  },
  /** Upstash Redis (distributed rate limit). Also accepts the Vercel integration names (KV_*). */
  get upstashRestUrl() {
    return process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
  },
  get upstashRestToken() {
    return process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
  },
  get throttleLimit() {
    return int('THROTTLE_LIMIT', 60);
  },
  get bookingThrottleLimit() {
    return int('BOOKING_THROTTLE_LIMIT', 10);
  },
};

export const SESSION_COOKIE = 'agendai_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
