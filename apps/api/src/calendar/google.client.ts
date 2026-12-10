import { Injectable } from '@nestjs/common';
import { env } from '../common/env.js';

export const GOOGLE_SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events'];

/** Event as returned by events.list (only the fields used to tell whether it takes the slot). */
export interface GoogleListedEvent {
  status?: string;
  transparency?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  extendedProperties?: { private?: Record<string, string> };
  attendees?: Array<{ self?: boolean; responseStatus?: string }>;
}

export interface GoogleEventBody {
  summary: string;
  description: string;
  location: string;
  start: { dateTime: string; timeZone: string };
  end: { dateTime: string; timeZone: string };
  status: 'confirmed' | 'tentative';
  extendedProperties: { private: Record<string, string> };
}

/** Minimal Google REST client (OAuth 2.0 + Calendar API v3). */
@Injectable()
export class GoogleClient {
  private readonly tokenCache = new Map<string, { token: string; expiresAt: number }>();

  get enabled(): boolean {
    return Boolean(env.googleClientId && env.googleClientSecret);
  }

  get redirectUri(): string {
    return `${env.publicApiUrl}/integrations/google/callback`;
  }

  authUrl(state: string): string {
    const params = new URLSearchParams({
      client_id: env.googleClientId,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: GOOGLE_SCOPES.join(' '),
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
      state,
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async exchangeCode(code: string): Promise<{ refreshToken: string; email: string | null }> {
    const data = await this.tokenRequest({ code, grant_type: 'authorization_code', redirect_uri: this.redirectUri });
    if (!data.refresh_token) throw new Error('O Google não devolveu refresh token. Remova o acesso do app na sua conta Google e conecte de novo.');
    return { refreshToken: data.refresh_token, email: emailFromIdToken(data.id_token) };
  }

  async accessToken(refreshToken: string): Promise<string> {
    const cached = this.tokenCache.get(refreshToken);
    if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;
    const data = await this.tokenRequest({ refresh_token: refreshToken, grant_type: 'refresh_token' });
    if (!data.access_token) throw new Error('Google: falha ao renovar o acesso.');
    this.tokenCache.set(refreshToken, { token: data.access_token, expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000 });
    return data.access_token;
  }

  /** Creates or updates the event and returns its id. An event deleted in Google is recreated. */
  async upsertEvent(accessToken: string, calendarId: string, eventId: string | null, body: GoogleEventBody): Promise<string> {
    const base = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`;
    if (eventId) {
      const res = await fetch(`${base}/${encodeURIComponent(eventId)}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) return eventId;
      if (res.status !== 404 && res.status !== 410) throw new Error(`Google Calendar: HTTP ${res.status}`);
    }
    const res = await fetch(base, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string };
    if (!res.ok || !data.id) throw new Error(`Google Calendar: HTTP ${res.status}`);
    return data.id;
  }

  /** Calendar events in the range (recurring ones already expanded). Uses the calendar.events scope. */
  async listEvents(accessToken: string, calendarId: string, timeMin: Date, timeMax: Date): Promise<GoogleListedEvent[]> {
    const items: GoogleListedEvent[] = [];
    let pageToken: string | undefined;
    for (let page = 0; page < 5; page++) {
      const params = new URLSearchParams({
        timeMin: timeMin.toISOString(),
        timeMax: timeMax.toISOString(),
        singleEvents: 'true',
        maxResults: '250',
        fields: 'nextPageToken,items(status,transparency,start,end,extendedProperties,attendees(self,responseStatus))',
        ...(pageToken ? { pageToken } : {}),
      });
      const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?${params.toString()}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(4_000),
      });
      const data = (await res.json().catch(() => ({}))) as { items?: GoogleListedEvent[]; nextPageToken?: string };
      if (!res.ok) throw new Error(`Google Calendar: HTTP ${res.status}`);
      items.push(...(data.items ?? []));
      pageToken = data.nextPageToken;
      if (!pageToken) break;
    }
    return items;
  }

  async deleteEvent(accessToken: string, calendarId: string, eventId: string): Promise<void> {
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
      { method: 'DELETE', headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(10_000) },
    );
    if (!res.ok && res.status !== 404 && res.status !== 410) throw new Error(`Google Calendar: HTTP ${res.status}`);
  }

  async revoke(refreshToken: string): Promise<void> {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(refreshToken)}`, {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
    }).catch(() => undefined);
  }

  private async tokenRequest(params: Record<string, string>) {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: env.googleClientId, client_secret: env.googleClientSecret, ...params }),
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      id_token?: string;
      error_description?: string;
    };
    if (!res.ok) throw new Error(`Google OAuth: ${data.error_description ?? `HTTP ${res.status}`}`);
    return data;
  }
}

/** Reads the e-mail from the id_token (it came straight from Google over TLS; used only for display). */
export function emailFromIdToken(idToken: string | undefined): string | null {
  const payload = idToken?.split('.')[1];
  if (!payload) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { email?: string };
    return data.email ?? null;
  } catch {
    return null;
  }
}
