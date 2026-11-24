import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useReminderPreferences } from "@/hooks/useReminderPreferences";
import { useFocusController } from "./FocusController";

export default function TaskReminders({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const preferences = useReminderPreferences(userId);
  const focus = useFocusController();
  const canRemind = preferences.data?.notifications_enabled === true &&
    !(preferences.data.focus_mode && focus?.session?.deadline);
  const shown = useRef(new Set<string>());
  const { data } = useQuery({
    queryKey: ["due-reminders", userId],
    enabled: canRemind,
    retry: false,
    refetchInterval: 60_000,
    queryFn: async () => {
      const now = Date.now();
      const { data, error } = await supabase
        .from("tasks")
        .select("id,title,reminder_at")
        .eq("user_id", userId)
        .eq("completed", false)
        .gte("reminder_at", new Date(now - 86_400_000).toISOString())
        .lte("reminder_at", new Date(now).toISOString())
        .order("reminder_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return data;
    },
  });
  useEffect(() => {
    if (!canRemind) return;
    for (const task of data ?? []) {
      const id = `${task.id}:${task.reminder_at}`;
      if (shown.current.has(id)) continue;
      shown.current.add(id);
      toast("Rappel de tâche", {
        id: `task-reminder:${id}`,
        description: task.title,
        action: { label: "Voir les tâches", onClick: () => navigate("/tasks?status=pending") },
      });
    }
  }, [canRemind, data, navigate]);
  return null;
}
