import { parseLocalDate, localDayRange, type TimeRange } from '../availability/availability.engine.js';
import type { GoogleListedEvent } from './google.client.js';

/**
 * Turns Google events into busy intervals (pure, tested function).
 * Ignores: Agendaí's own events (they already count as appointments), cancelled ones, ones marked as
 * "Free" (transparent) and declined invitations. All-day events take the whole day in the business time zone.
 */
export function busyFromGoogleEvents(events: GoogleListedEvent[], timezone: string): TimeRange[] {
  const busy: TimeRange[] = [];
  for (const e of events) {
    if (e.status === 'cancelled' || e.transparency === 'transparent') continue;
    if (e.extendedProperties?.private?.agendaiAppointmentId) continue;
    if (e.attendees?.some((a) => a.self && a.responseStatus === 'declined')) continue;
    if (e.start?.dateTime && e.end?.dateTime) {
      const start = new Date(e.start.dateTime);
      const end = new Date(e.end.dateTime);
      if (!Number.isNaN(start.getTime()) && end > start) busy.push({ start, end });
    } else if (e.start?.date && e.end?.date) {
      try {
        // ? end.date is exclusive in Google
        busy.push({ start: localDayRange(parseLocalDate(e.start.date), timezone).start, end: localDayRange(parseLocalDate(e.end.date), timezone).start });
      } catch {
        // * malformed date: ignore it
      }
    }
  }
  return busy;
}
