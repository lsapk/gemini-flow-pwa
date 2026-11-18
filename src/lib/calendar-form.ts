import { parisWallTime, toParisInput } from "./student.ts";

export function calendarDateTime(value: string, original?: string): string {
  return original && value === toParisInput(original)
    ? original
    : parisWallTime(value);
}

export function shiftCalendarDay(value: string, delta: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new Error("Renseignez une date valide.");
  const date = new Date(`${value}T00:00:00Z`);
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  )
    throw new Error("Renseignez une date valide.");
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}
export function parisCalendarDay(value: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value
    : toParisInput(value).slice(0, 10);
}

export function parisCalendarWeek(day: string) {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  const first = shiftCalendarDay(day, -((weekday + 6) % 7));
  const next = shiftCalendarDay(first, 7);
  return {
    first,
    next,
    start: parisWallTime(`${first}T00:00`),
    end: parisWallTime(`${next}T00:00`),
  };
}
