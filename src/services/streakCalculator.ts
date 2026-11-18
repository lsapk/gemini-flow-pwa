import { supabase } from "@/integrations/supabase/client";
import { readAllPages } from "@/lib/pagination";
import {
  calculateHabitProgress,
  normalizeDaysOfWeek,
  type HabitSchedule,
} from "@/lib/habit-progress";
import { parisDateKey } from "@/lib/task-planning";

type HabitCompletionRow = {
  habit_id: string | null;
  completed_date: string;
};

export function groupHabitCompletions(completions: HabitCompletionRow[]) {
  const byHabit = new Map<string, Set<string>>();
  for (const { habit_id, completed_date } of completions) {
    if (!habit_id) continue;
    const dates = byHabit.get(habit_id) ?? new Set<string>();
    dates.add(completed_date);
    byHabit.set(habit_id, dates);
  }
  return byHabit;
}

export function fetchHabitCompletions(userId: string, habitId?: string, signal?: AbortSignal) {
  return readAllPages((from, to) => {
    let query = supabase
      .from("habit_completions")
      .select("habit_id, completed_date, created_at")
      .eq("user_id", userId)
      .not("habit_id", "is", null)
      .order("id")
      .range(from, to);
    if (habitId) query = query.eq("habit_id", habitId);
    return signal ? query.abortSignal(signal) : query;
  });
}

export function calculateStreakFromDates(
  completionDates: Iterable<string>,
  daysOfWeek?: number[] | null,
  baseDate: Date = new Date(),
): number {
  return calculateHabitProgress(completionDates, { days_of_week: daysOfWeek }, parisDateKey(baseDate)).streak;
}

export function calculateHabitStreakMap(
  habits: (HabitSchedule & { id: string })[],
  completions: HabitCompletionRow[],
  baseDate: Date = new Date(),
): Record<string, number> {
  const completionMap = groupHabitCompletions(completions);
  const date = parisDateKey(baseDate);
  return Object.fromEntries(habits.map((habit) => [
    habit.id,
    calculateHabitProgress(completionMap.get(habit.id) ?? [], habit, date).streak,
  ]));
}

export async function calculateStreak(
  habitId: string,
  userId: string,
  daysOfWeek?: number[] | null,
): Promise<number> {
  const completions = await fetchHabitCompletions(userId, habitId);
  return calculateStreakFromDates(
    completions.map(({ completed_date }) => completed_date),
    daysOfWeek,
  );
}

export { normalizeDaysOfWeek };
