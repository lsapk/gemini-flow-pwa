export type HabitFrequency = "daily" | "weekly" | "monthly";

export type HabitSchedule = {
  frequency?: string;
  target?: number;
  days_of_week?: number[] | null;
};

export function habitFrequency(frequency?: string): HabitFrequency {
  return frequency === "weekly" || frequency === "monthly" ? frequency : "daily";
}

export function normalizeDaysOfWeek(days?: number[] | null): number[] | null {
  const normalized = [...new Set((days ?? []).map((day) => day === 7 ? 0 : day))]
    .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
    .sort((a, b) => a - b);
  return normalized.length ? normalized : null;
}

export function habitTarget(schedule: HabitSchedule): number {
  return habitFrequency(schedule.frequency) === "daily"
    ? 1
    : Math.max(1, Math.trunc(schedule.target) || 1);
}

export function maxHabitTarget(schedule: HabitSchedule): number {
  const days = normalizeDaysOfWeek(schedule.days_of_week)?.length ?? 7;
  switch (habitFrequency(schedule.frequency)) {
    case "weekly": return days;
    case "monthly": return days * 4;
    default: return 1;
  }
}

function calendarDate(key: string): Date {
  return new Date(`${key}T00:00:00Z`);
}

export function shiftDateKey(key: string, days: number): string {
  const date = calendarDate(key);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function isHabitScheduledOn(schedule: HabitSchedule, key: string): boolean {
  const days = normalizeDaysOfWeek(schedule.days_of_week);
  return !days || days.includes(calendarDate(key).getUTCDay());
}

function periodStart(key: string, frequency: HabitFrequency): string {
  if (frequency === "monthly") return `${key.slice(0, 7)}-01`;
  if (frequency === "weekly") {
    return shiftDateKey(key, -((calendarDate(key).getUTCDay() + 6) % 7));
  }
  return key;
}

export function calculateHabitProgress(
  dates: Iterable<string>,
  schedule: HabitSchedule,
  asOf: string,
) {
  const frequency = habitFrequency(schedule.frequency);
  const target = habitTarget(schedule);
  const completed = new Set<string>();
  const counts = new Map<string, number>();
  let lastCompletion: string | undefined;

  for (const key of dates) {
    if (key > asOf || completed.has(key)) continue;
    completed.add(key);
    if (!lastCompletion || key > lastCompletion) lastCompletion = key;
    const period = periodStart(key, frequency);
    counts.set(period, (counts.get(period) ?? 0) + 1);
  }

  const currentPeriod = periodStart(asOf, frequency);
  const periodCount = counts.get(currentPeriod) ?? 0;
  let cursor = asOf;
  let streak = 0;

  // The current period can still be completed, so only a missed prior period breaks a streak.
  if (periodCount < target) cursor = shiftDateKey(currentPeriod, -1);
  while (lastCompletion) {
    if (frequency === "daily" && !isHabitScheduledOn(schedule, cursor)) {
      cursor = shiftDateKey(cursor, -1);
      continue;
    }
    const period = periodStart(cursor, frequency);
    if ((counts.get(period) ?? 0) < target) break;
    streak += 1;
    cursor = shiftDateKey(period, -1);
  }

  return {
    isCompleted: completed.has(asOf),
    totalCompletions: completed.size,
    periodCount,
    target,
    streak,
    lastCompletion,
  };
}
