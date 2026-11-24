import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function useReminderPreferences(userId?: string) {
  return useQuery({
    queryKey: ["reminder-preferences", userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase.from("user_settings")
        .select("notifications_enabled,focus_mode")
        .eq("id", userId!)
        .maybeSingle();
      if (error) throw error;
      return { notifications_enabled: data?.notifications_enabled ?? true, focus_mode: data?.focus_mode ?? false };
    },
  });
}
