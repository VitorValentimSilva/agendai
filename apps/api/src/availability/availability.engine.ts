/**
 * Availability engine — PURE functions (no database, no global clock).
 *
 * Every absolute date/time input is in UTC (Date objects). The rules
 * (working hours, "today", days-ahead limit) are evaluated in the business time zone.
 */
import { TZDate } from '@date-fns/tz';

export interface TimeRange {
  start: Date;
  end: Date;
}

export interface WorkingInterval {
  /** 0 = Sunday ... 6 = Saturday */
  weekday: number;
  /** minutes since 00:00 in the business time zone */
  startMinute: number;
  endMinute: number;
}

export interface ProfessionalSchedule {
  professionalId: string;
  workingHours: WorkingInterval[];
  /** Busy periods: non-cancelled appointments and time off (of the professional or the business). */
  busy: TimeRange[];
}

export interface SlotRules {
  timezone: string;
  slotIntervalMinutes: number;
  minAdvanceMinutes: number;
  maxAdvanceDays: number;
}

export interface Slot {
  start: Date;
  end: Date;
}

export interface AnySlot extends Slot {
  professionalIds: string[];
}

export interface LocalDate {
  year: number;
  month: number; // * 1-12
  day: number;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MINUTE_MS = 60_000;

export function parseLocalDate(date: string): LocalDate {
  const match = DATE_RE.exec(date);
  if (!match) throw new Error(`Data inválida: ${date}`);
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    throw new Error(`Data inválida: ${date}`);
  }
  return { year, month, day };
}

export function formatLocalDate({ year, month, day }: LocalDate): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Weekday of a calendar date (time zone independent). */
export function weekdayOf(date: LocalDate): number {
  return new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();
}

/** Number of days between two calendar dates (b - a). */
export function diffInCalendarDays(a: LocalDate, b: LocalDate): number {
  const ta = Date.UTC(a.year, a.month - 1, a.day);
  const tb = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((tb - ta) / 86_400_000);
}

export function addCalendarDays(date: LocalDate, days: number): LocalDate {
  const d = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/** Calendar date of an instant in the given time zone. */
export function toLocalDate(instant: Date, timezone: string): LocalDate {
  const z = new TZDate(instant.getTime(), timezone);
  return { year: z.getFullYear(), month: z.getMonth() + 1, day: z.getDate() };
}

/** UTC instant for "local date + minutes since 00:00" in the time zone. */
export function localMinuteToInstant(date: LocalDate, minute: number, timezone: string): Date {
  const z = new TZDate(date.year, date.month - 1, date.day, Math.floor(minute / 60), minute % 60, 0, timezone);
  return new Date(z.getTime());
}

/** [00:00, 24:00) of the local day, in UTC. */
export function localDayRange(date: LocalDate, timezone: string): TimeRange {
  return {
    start: localMinuteToInstant(date, 0, timezone),
    end: localMinuteToInstant(addCalendarDays(date, 1), 0, timezone),
  };
}

export function overlaps(a: TimeRange, b: TimeRange): boolean {
  return a.start.getTime() < b.end.getTime() && b.start.getTime() < a.end.getTime();
}

/** Is the date within the booking window (today .. today + maxAdvanceDays)? */
export function isWithinBookingWindow(date: LocalDate, rules: SlotRules, now: Date): boolean {
  const today = toLocalDate(now, rules.timezone);
  const diff = diffInCalendarDays(today, date);
  return diff >= 0 && diff <= rules.maxAdvanceDays;
}

export interface ComputeSlotsInput {
  date: LocalDate;
  rules: SlotRules;
  durationMinutes: number;
  schedule: ProfessionalSchedule;
  now: Date;
}

/** Free slots of ONE professional on a local date. */
export function computeProfessionalSlots({ date, rules, durationMinutes, schedule, now }: ComputeSlotsInput): Slot[] {
  if (durationMinutes <= 0 || rules.slotIntervalMinutes <= 0) return [];
  if (!isWithinBookingWindow(date, rules, now)) return [];

  const weekday = weekdayOf(date);
  const earliest = now.getTime() + rules.minAdvanceMinutes * MINUTE_MS;
  const intervals = schedule.workingHours
    .filter((w) => w.weekday === weekday)
    .sort((a, b) => a.startMinute - b.startMinute);

  const slots: Slot[] = [];
  const seen = new Set<number>();

  for (const interval of intervals) {
    for (
      let minute = interval.startMinute;
      minute + durationMinutes <= interval.endMinute;
      minute += rules.slotIntervalMinutes
    ) {
      const start = localMinuteToInstant(date, minute, rules.timezone);
      const end = new Date(start.getTime() + durationMinutes * MINUTE_MS);
      if (start.getTime() < earliest) continue;
      if (seen.has(start.getTime())) continue;
      const candidate = { start, end };
      if (schedule.busy.some((b) => overlaps(candidate, b))) continue;
      seen.add(start.getTime());
      slots.push(candidate);
    }
  }

  return slots.sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** "Any professional": union of the slots, showing who is free in each one. */
export function computeAnySlots(
  input: Omit<ComputeSlotsInput, 'schedule'> & { schedules: ProfessionalSchedule[] },
): AnySlot[] {
  const byStart = new Map<number, AnySlot>();
  for (const schedule of input.schedules) {
    for (const slot of computeProfessionalSlots({ ...input, schedule })) {
      const key = slot.start.getTime();
      const existing = byStart.get(key);
      if (existing) existing.professionalIds.push(schedule.professionalId);
      else byStart.set(key, { ...slot, professionalIds: [schedule.professionalId] });
    }
  }
  return [...byStart.values()].sort((a, b) => a.start.getTime() - b.start.getTime());
}

/**
 * Picks the professional for "any": the free one with the fewest appointments that day.
 * Tie: keeps the received order (display order), so it is deterministic.
 */
export function pickLeastBusyProfessional(
  candidateIds: string[],
  appointmentsCountByProfessional: Record<string, number>,
): string[] {
  return candidateIds
    .map((id, index) => ({ id, index, count: appointmentsCountByProfessional[id] ?? 0 }))
    .sort((a, b) => a.count - b.count || a.index - b.index)
    .map((c) => c.id);
}
