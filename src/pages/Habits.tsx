import React, { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Target, Archive, CalendarIcon, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useSoundService } from "@/hooks/useSoundService";
import { fetchHabitCompletions, groupHabitCompletions } from "@/services/streakCalculator";
import { calculateHabitProgress, habitFrequency, isHabitScheduledOn, normalizeDaysOfWeek } from "@/lib/habit-progress";
import { readAllPages } from "@/lib/pagination";
import { parisDateKey } from "@/lib/task-planning";
import CreateModal from "@/components/modals/CreateModal";
import CreateHabitForm from "@/components/modals/CreateHabitForm";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { format, parseISO } from "date-fns";
import { fr } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { toLocalDateKey } from "@/utils/dateUtils";
import { motion, AnimatePresence } from "framer-motion";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import HabitList, { type HabitListItem } from "@/components/HabitList";

export default function Habits() {
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<HabitListItem | null>(null);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [habitToDelete, setHabitToDelete] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState("active");
  const [historicalDate, setHistoricalDate] = useState<string>();
  const [showAll, setShowAll] = useState(false);
  const completionWrites = useRef(new Set<string>());
  const reorderPending = useRef(false);
  const { user } = useAuth();
  const sound = useSoundService();
  const queryClient = useQueryClient();
  const userId = user?.id;
  const queryKey = ["habit-history", userId];
  const today = parisDateKey(new Date());
  const selectedKey = historicalDate ?? today;
  const selectedDate = parseISO(selectedKey);
  const isViewingToday = selectedKey === today;

  const historyQuery = useQuery({
    queryKey,
    enabled: !!userId,
    queryFn: async ({ signal }) => {
      const [rows, events] = await Promise.all([
        readAllPages((from, to) => supabase.from("habits")
          .select("*")
          .eq("user_id", userId)
          .order("sort_order")
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, to)
          .abortSignal(signal)),
        fetchHabitCompletions(userId, undefined, signal),
      ]);
      return { rows, completions: groupHabitCompletions(events) };
    },
  });

  const allHabits: HabitListItem[] = (historyQuery.data?.rows ?? []).map((habit) => {
    const dates = historyQuery.data.completions.get(habit.id) ?? new Set<string>();
    const progress = calculateHabitProgress(dates, habit, selectedKey);
    return {
      ...habit,
      frequency: habitFrequency(habit.frequency),
      days_of_week: normalizeDaysOfWeek(habit.days_of_week) ?? undefined,
      streak: progress.streak,
      total_completions: progress.totalCompletions,
      is_completed_today: progress.isCompleted,
      lastCompletion: progress.lastCompletion,
      periodCount: progress.periodCount,
      target: progress.target,
      scheduled: isHabitScheduledOn(habit, selectedKey),
    };
  });
  const existedOnSelectedDate = (habit: HabitListItem) =>
    habit.is_completed_today || !habit.created_at || parisDateKey(new Date(habit.created_at)) <= selectedKey;
  const habits = allHabits.filter((habit) =>
    !habit.is_archived && existedOnSelectedDate(habit) && (showAll || habit.scheduled || habit.is_completed_today)
  );
  const archivedHabits = allHabits.filter((habit) => habit.is_archived);
  const dueHabits = habits.filter((habit) => habit.scheduled || habit.is_completed_today);
  const completedToday = dueHabits.filter((habit) => habit.is_completed_today).length;
  const completionRate = dueHabits.length ? Math.round(completedToday / dueHabits.length * 100) : 0;

  const refreshHabits = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey }),
      queryClient.invalidateQueries({ queryKey: ["analytics", userId] }),
      queryClient.invalidateQueries({ queryKey: ["overview", userId] }),
    ]);
  };

  const handleEdit = (habit: HabitListItem) => { setEditingHabit(habit); setIsEditModalOpen(true); };
  const requestDelete = (habitId: string) => { setHabitToDelete(habitId); setIsDeleteDialogOpen(true); };

  const confirmDelete = async () => {
    if (!userId || !habitToDelete) return;
    try {
      const { error } = await supabase.from("habits").delete().eq("id", habitToDelete).eq("user_id", userId);
      if (error) throw error;
      sound.playDelete();
      toast.success("Habitude supprimée !");
      await refreshHabits();
    } catch (error) {
      console.error("Error deleting habit:", error);
      toast.error("Erreur lors de la suppression de l’habitude");
    } finally {
      setIsDeleteDialogOpen(false);
      setHabitToDelete(null);
    }
  };

  const toggleArchive = async (habitId: string, isArchived: boolean) => {
    if (!userId) return;
    try {
      const { error } = await supabase.from("habits")
        .update({ is_archived: !isArchived }).eq("id", habitId).eq("user_id", userId);
      if (error) throw error;
      toast.success(isArchived ? "Habitude restaurée !" : "Habitude archivée !");
      await refreshHabits();
    } catch (error) {
      console.error("Error toggling archive:", error);
      toast.error("Erreur lors de l’archivage");
    }
  };

  const toggleHabitCompletion = async (habitId: string, isCompleted: boolean) => {
    if (!userId || completionWrites.current.has(habitId)) return;
    const habit = allHabits.find((item) => item.id === habitId);
    if (!habit) return;
    if (!isCompleted && !habit.scheduled) {
      sound.playError();
      toast.error("Cette habitude n’est pas prévue pour cette date");
      return;
    }

    completionWrites.current.add(habitId);
    try {
      const { error } = isCompleted
        ? await supabase.from("habit_completions").delete()
            .eq("habit_id", habitId).eq("user_id", userId).eq("completed_date", selectedKey)
        : await supabase.from("habit_completions").upsert(
            { habit_id: habitId, user_id: userId, completed_date: selectedKey },
            { onConflict: "habit_id,user_id,completed_date", ignoreDuplicates: true }
          );
      if (error) throw error;

      // The completion row remains authoritative if the stored summary write fails.
      const refresh = refreshHabits();
      if (isCompleted) {
        sound.playUncomplete();
        toast.info("L’habitude n’est plus marquée comme faite.");
      } else {
        sound.playComplete();
        toast.success("Habitude complétée !");
        if (isViewingToday && dueHabits.every((item) => item.id === habitId || item.is_completed_today)) {
          setTimeout(() => sound.playSuccess(), 300);
        }
      }

      try {
        const completions = await fetchHabitCompletions(userId, habitId);
        const metrics = calculateHabitProgress(completions.map((row) => row.completed_date), habit, today);
        const last = completions.find((row) => row.completed_date === metrics.lastCompletion);
        const { error: summaryError } = await supabase.from("habits")
          .update({ streak: metrics.streak, last_completed_at: last?.created_at ?? null })
          .eq("id", habitId).eq("user_id", userId);
        if (summaryError) throw summaryError;
        if (!isCompleted && metrics.streak > habit.streak && metrics.streak % 7 === 0) {
          sound.playStreakMilestone();
        }
      } catch (error) {
        console.error("Error updating stored habit summary:", error);
      }
      await refresh;
    } catch (error) {
      console.error("Error toggling habit completion:", error);
      sound.playError();
      toast.error("Erreur lors de la mise à jour de l’habitude");
    } finally {
      completionWrites.current.delete(habitId);
    }
  };

  const handleCreateSuccess = () => {
    setIsCreateModalOpen(false);
    sound.playCreate();
    void refreshHabits();
  };
  const handleEditSuccess = () => {
    setIsEditModalOpen(false);
    setEditingHabit(null);
    void refreshHabits();
  };

  const handleReorder = async (reorderedHabits: HabitListItem[]) => {
    if (!userId || reorderPending.current) return;
    const reorderedIds = new Set(reorderedHabits.map((habit) => habit.id));
    let next = 0;
    const reordered = allHabits.map((habit) =>
      reorderedIds.has(habit.id) ? reorderedHabits[next++] : habit
    );

    reorderPending.current = true;
    try {
      const results = await Promise.allSettled(reordered.map((habit, index) => {
        if (habit.sort_order === index) return null;
        return supabase.from("habits").update({ sort_order: index })
          .eq("id", habit.id).eq("user_id", userId).select("id").single();
      }));
      const failed = results.find((result) => result.status === "rejected" || result.value?.error);
      if (failed) throw failed.status === "rejected" ? failed.reason : failed.value.error;
    } catch (error) {
      console.error("Error saving habit order:", error);
      toast.error("Erreur lors de la sauvegarde de l’ordre");
    } finally {
      await refreshHabits();
      reorderPending.current = false;
    }
  };

  const currentHabits = activeTab === "active" ? habits : archivedHabits;
  const isLoading = historyQuery.isPending;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="space-y-4">
        {/* Header */}
        <div className="page-intro flex items-center justify-between">
          <div className="space-y-1">
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Habitudes</h1>
            {dueHabits.length > 0 && (
              <div className="flex items-center gap-3">
                <span className="text-sm text-muted-foreground">
                  {completedToday}/{dueHabits.length} {isViewingToday ? "aujourd'hui" : format(selectedDate, "dd/MM", { locale: fr })}
                </span>
                <Progress value={completionRate} className="w-24 h-1.5" />
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              variant={showAll ? "default" : "outline"}
              size="sm"
              className="rounded-xl text-xs sm:text-sm"
              onClick={() => setShowAll(v => !v)}
              title={showAll ? "Filtrer par jour" : "Voir toutes les habitudes"}
            >
              {showAll ? "Filtrer par jour" : "Voir toutes"}
            </Button>
            {!isViewingToday && (
              <Button
                variant="ghost"
                size="sm"
                className="text-xs text-primary"
                onClick={() => setHistoricalDate(undefined)}
              >
                Aujourd'hui
              </Button>
            )}
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(
                    "justify-start text-left font-normal text-xs sm:text-sm rounded-xl",
                    !selectedDate && "text-muted-foreground"
                  )}
                  size="sm"
                  disabled={showAll}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  <span className="hidden sm:inline">{selectedDate ? format(selectedDate, "dd/MM/yyyy", { locale: fr }) : "Date"}</span>
                  <span className="sm:hidden">{selectedDate ? format(selectedDate, "dd/MM", { locale: fr }) : "Date"}</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="end">
                <Calendar
                  mode="single"
                  selected={selectedDate}
                  onSelect={(date) => date && setHistoricalDate(toLocalDateKey(date))}
                  initialFocus
                  locale={fr}
                  disabled={(date) => toLocalDateKey(date) > today}
                />
              </PopoverContent>
            </Popover>
            <Button onClick={() => setIsCreateModalOpen(true)} size="sm" className="rounded-xl">
              <Plus className="h-4 w-4 mr-1" />
              <span className="hidden sm:inline">Nouvelle habitude</span>
              <span className="sm:hidden">Nouveau</span>
            </Button>
          </div>
        </div>

        {/* Date indicator when not viewing today */}
        {!isViewingToday && (
          <div className="text-xs text-muted-foreground bg-muted/50 rounded-lg px-3 py-2 text-center">
            📅 Vous consultez le {format(selectedDate, "EEEE d MMMM yyyy", { locale: fr })}
          </div>
        )}

        {/* Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="active" className="flex items-center gap-2">
              <Target className="h-4 w-4" />
              Actives ({habits.length})
            </TabsTrigger>
            <TabsTrigger value="archived" className="flex items-center gap-2">
              <Archive className="h-4 w-4" />
              Archivées ({archivedHabits.length})
            </TabsTrigger>
          </TabsList>

          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
            >
              <TabsContent value={activeTab} className="mt-4">
                {historyQuery.isError ? (
                  <div role="alert" className="rounded-xl border p-4">
                    <p>Impossible de charger les habitudes.</p>
                    <Button variant="outline" size="sm" className="mt-2" onClick={() => historyQuery.refetch()}>
                      Réessayer
                    </Button>
                  </div>
                ) : isLoading ? (
                  <div className="grid gap-3">
                    {[1, 2, 3].map((i) => (
                      <Card key={i} className="animate-pulse backdrop-blur-sm bg-card/60">
                        <CardContent className="p-4">
                          <div className="h-5 bg-muted/60 rounded-xl mb-3"></div>
                          <div className="h-4 bg-muted/40 rounded-xl w-2/3"></div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                ) : currentHabits.length === 0 ? (
                  <div className="flex flex-col items-center justify-center p-8 text-center bg-card/30 rounded-3xl border border-border/40 backdrop-blur-sm">
                    <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-4">
                      <RefreshCw className="w-8 h-8 text-primary" />
                    </div>
                    <h3 className="text-xl font-bold mb-2">{activeTab === "active" ? "Pas encore d'habitudes" : "Aucune habitude archivée"}</h3>
                    <p className="text-muted-foreground mb-6 max-w-sm">{activeTab === "active" ? "Créez de bonnes habitudes pour améliorer votre productivité." : "Les habitudes archivées apparaîtront ici."}</p>
                    {activeTab === "active" && (
                      <Button onClick={() => setIsCreateModalOpen(true)} size="sm" className="rounded-xl">
                        <Plus className="h-4 w-4 mr-2" />Créer votre première habitude
                      </Button>
                    )}
                  </div>
                ) : (
                  <HabitList 
                    habits={currentHabits}
                    loading={isLoading}
                    onDelete={requestDelete}
                    onEdit={handleEdit}
                    onComplete={toggleHabitCompletion}
                    isViewingToday={isViewingToday}
                    selectedWeekday={selectedDate.getDay()}
                    onArchive={toggleArchive}
                    onReorder={handleReorder}
                    showArchived={activeTab === "archived"}
                  />
                )}
              </TabsContent>
            </motion.div>
          </AnimatePresence>
        </Tabs>
      </div>

      {isCreateModalOpen && <CreateModal type="habit" onSuccess={handleCreateSuccess} />}

      <Dialog open={isEditModalOpen} onOpenChange={setIsEditModalOpen}>
        <DialogContent className="max-w-md mx-auto">
          <DialogHeader>
            <DialogTitle>Modifier l'habitude</DialogTitle>
          </DialogHeader>
          <CreateHabitForm onSuccess={handleEditSuccess} habit={editingHabit} />
        </DialogContent>
      </Dialog>
      
      <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <AlertDialogContent className="max-w-md mx-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>Êtes-vous sûr ?</AlertDialogTitle>
            <AlertDialogDescription>
              Cette action est irréversible. L'habitude sera définitivement supprimée.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col sm:flex-row gap-2">
            <AlertDialogCancel className="w-full sm:w-auto">Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="w-full sm:w-auto">Supprimer</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
