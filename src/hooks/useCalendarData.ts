import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  parisCalendarDay,
  shiftCalendarDay,
  type parisCalendarWeek,
} from "@/lib/calendar-form";
import { studentService } from "@/services/student-service";
import { useAuth } from "./useAuth";

export interface CalendarItem {
  id: string;
  title: string;
  description?: string;
  date: string;
  type: "task" | "goal" | "student_course" | "student_deadline";
  completed?: boolean;
  allDay?: boolean;
  endsAt?: string;
  location?: string;
}

export function useCalendarData({
  first,
  next,
  start,
  end,
}: ReturnType<typeof parisCalendarWeek>) {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["calendar-local", user?.id, start, end],
    enabled: Boolean(user),
    queryFn: async () => {
      const tasks: CalendarItem[] = [],
        goals: CalendarItem[] = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await supabase
          .from("tasks")
          .select("id,title,description,due_date,completed")
          .eq("user_id", user!.id)
          .gte("due_date", start)
          .lt("due_date", end)
          .order("id")
          .range(offset, offset + 499);
        if (error)
          throw new Error(
            "Vos échéances ne peuvent pas être chargées. Réessayez.",
          );
        tasks.push(
          ...(data || []).map((task) => ({
            id: task.id,
            title: task.title,
            description: task.description || undefined,
            date: task.due_date!,
            completed: task.completed,
            type: "task" as const,
          })),
        );
        if (!data || data.length < 500) break;
      }
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await supabase
          .from("goals")
          .select("id,title,description,target_date,completed")
          .eq("user_id", user!.id)
          .gte("target_date", shiftCalendarDay(first, -1))
          .lt("target_date", next)
          .order("id")
          .range(offset, offset + 499);
        if (error)
          throw new Error(
            "Vos objectifs ne peuvent pas être chargés. Réessayez.",
          );
        goals.push(
          ...(data || [])
            .filter((goal) => {
              const day = parisCalendarDay(goal.target_date!);
              return day >= first && day < next;
            })
            .map((goal) => ({
              id: goal.id,
              title: goal.title,
              description: goal.description || undefined,
              date: goal.target_date!,
              completed: goal.completed,
              type: "goal" as const,
            })),
        );
        if (!data || data.length < 500) break;
      }
      return [...tasks, ...goals];
    },
    retry: false,
  });
  const student = useQuery({
    queryKey: ["calendar-local", user?.id, "student", start, end],
    enabled: Boolean(user),
    queryFn: async (): Promise<CalendarItem[]> => {
      const { deadlines, courses } = await studentService.getCalendarItems(
        user!.id,
        start,
        end,
      );
      return [
        ...deadlines.map((item) => ({
          id: item.id,
          title: item.title,
          date: item.due_at,
          type: "student_deadline" as const,
          completed: item.completed,
          location: item.location,
        })),
        ...courses.map((item) => ({
          id: item.id!,
          title: item.title,
          date: item.starts_at!,
          type: "student_course" as const,
          allDay: item.all_day,
          endsAt: item.ends_at || undefined,
          location: item.location,
        })),
      ];
    },
    retry: false,
  });
  return {
    items: [...(query.data || []), ...(student.data || [])].sort(
      (a, b) => Date.parse(a.date) - Date.parse(b.date),
    ),
    isLoading: query.isLoading || student.isLoading,
    error: query.error || student.error,
    reload: () => Promise.all([query.refetch(), student.refetch()]),
  };
}
