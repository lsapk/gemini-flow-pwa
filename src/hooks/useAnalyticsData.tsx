import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { calculateHabitProgress, shiftDateKey } from "@/lib/habit-progress";
import { readAllPages } from "@/lib/pagination";
import { parisWallTime } from "@/lib/student";
import { parisDateKey, taskDateKey } from "@/lib/task-planning";
import { fetchHabitCompletions, groupHabitCompletions } from "@/services/streakCalculator";

const priorities = [
  ["high", "Élevée"],
  ["medium", "Moyenne"],
  ["low", "Faible"],
  ["other", "Non définie"],
] as const;
const empty = {
  habitsData: [] as { name: string; value: number }[],
  tasksData: [] as { name: string; completed: number; pending: number }[],
  focusData: [] as { date: string; minutes: number }[],
  activityData: [] as { date: string; count: number }[],
  taskCompletionRate: 0,
  totalFocusTime: 0,
  streakCount: 0,
};

export const useAnalyticsData = () => {
  const { user } = useAuth();
  const userId = user?.id;
  const today = parisDateKey(new Date());
  const query = useQuery({
    queryKey: ["analytics", userId, today],
    enabled: !!userId,
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      if (!userId) throw new Error("Connexion requise");
      const dates = Array.from({ length: 7 }, (_, i) => shiftDateKey(today, i - 6));
      const fromTimestamp = parisWallTime(`${dates[0]}T00:00`);
      const endTimestamp = parisWallTime(`${shiftDateKey(today, 1)}T00:00`);
      const [habits, completions, tasks, focus, journal] = await Promise.all([
        readAllPages((from, to) => supabase.from("habits")
          .select("id,title,frequency,target,days_of_week,is_archived")
          .eq("user_id", userId).order("id").range(from, to).abortSignal(signal)),
        fetchHabitCompletions(userId, undefined, signal),
        readAllPages((from, to) => supabase.from("tasks")
          .select("priority,completed,created_at").eq("user_id", userId)
          .order("id").range(from, to).abortSignal(signal)),
        readAllPages((from, to) => supabase.from("focus_sessions")
          .select("duration,completed_at").eq("user_id", userId)
          .gte("completed_at", fromTimestamp).lt("completed_at", endTimestamp)
          .order("id").range(from, to).abortSignal(signal)),
        readAllPages((from, to) => supabase.from("journal_entries")
          .select("created_at").eq("user_id", userId)
          .gte("created_at", fromTimestamp).lt("created_at", endTimestamp)
          .order("id").range(from, to).abortSignal(signal)),
      ]);
      const grouped = new Map(priorities.map(([key, name]) => [key, { name, completed: 0, pending: 0 }]));
      const focusByDay = new Map(dates.map((date) => [date, 0]));
      const activityByDay = new Map(dates.map((date) => [date, 0]));
      const addActivity = (date: string | null) => {
        if (date && activityByDay.has(date)) activityByDay.set(date, activityByDay.get(date) + 1);
      };
      let completedTasks = 0;
      for (const task of tasks) {
        const priority = task.priority === "high" || task.priority === "medium" || task.priority === "low"
          ? task.priority : "other";
        grouped.get(priority)[task.completed ? "completed" : "pending"]++;
        if (task.completed) completedTasks++;
        addActivity(taskDateKey(task.created_at));
      }
      for (const entry of focus) {
        const date = taskDateKey(entry.completed_at);
        if (date && focusByDay.has(date)) {
          focusByDay.set(date, focusByDay.get(date) + Math.max(0, entry.duration || 0));
          addActivity(date);
        }
      }
      for (const entry of journal) addActivity(taskDateKey(entry.created_at));
      const byHabit = groupHabitCompletions(completions);
      for (const habitDates of byHabit.values()) {
        for (const date of dates) if (habitDates.has(date)) addActivity(date);
      }
      const habitsData = habits.filter((habit) => !habit.is_archived).map((habit) => ({
        name: habit.title,
        value: calculateHabitProgress(byHabit.get(habit.id) ?? [], habit, today).streak,
      }));
      return {
        habitsData,
        tasksData: [...grouped.values()].filter(({ completed, pending }) => completed + pending > 0),
        focusData: dates.map((date) => ({ date, minutes: Math.round(focusByDay.get(date)) })),
        activityData: dates.map((date) => ({ date, count: activityByDay.get(date) })),
        taskCompletionRate: tasks.length
          ? (completedTasks / tasks.length) * 100
          : 0,
        totalFocusTime: Math.round(
          [...focusByDay.values()].reduce((sum, value) => sum + value, 0),
        ),
        streakCount: habitsData.reduce((max, habit) => Math.max(max, habit.value), 0),
      };
    },
  });
  const { refetch: refetchQuery } = query;
  const refetch = useCallback(async () => {
    await refetchQuery();
  }, [refetchQuery]);
  return {
    ...(query.data ?? empty),
    isLoading: !!user && query.isPending,
    error: query.isError ? "Impossible de charger les statistiques. Réessayez." : null,
    refetch,
  };
};
