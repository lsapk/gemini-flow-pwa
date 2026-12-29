import React from "react";
import { useState, useEffect, useRef, useCallback } from "react";
import { Plus, Target, Archive, CalendarIcon, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useSoundService } from "@/hooks/useSoundService";
import { calculateHabitStreakMap, calculateStreak, normalizeDaysOfWeek } from "@/services/streakCalculator";
import CreateHabitForm from "@/components/modals/CreateHabitForm";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { format, subDays } from "date-fns";
import { fr } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { toLocalDateKey } from "@/utils/dateUtils";
import { motion, AnimatePresence } from "framer-motion";
import { Progress } from "@/components/ui/progress";
import { 
  Dialog, 
  DialogContent,
  DialogDescription,
  DialogHeader, 
  DialogTitle 
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import HabitList from "@/components/HabitList";
import { Habit } from "@/types";

export default function Habits() {
  const [habits, setHabits] = useState<Habit[]>([]);
  const [archivedHabits, setArchivedHabits] = useState<Habit[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [habitToDelete, setHabitToDelete] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState("active");
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [showAll, setShowAll] = useState(false);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const { user } = useAuth();
  const sound = useSoundService();


  const todayStr = useRef(toLocalDateKey(new Date()));

  const isViewingToday = toLocalDateKey(selectedDate) === todayStr.current;

  const completedToday = habits.filter(h => h.is_completed_today).length;
  const completionRate = habits.length > 0 ? Math.round((completedToday / habits.length) * 100) : 0;

  const updateHabitInLists = useCallback((habitId: string, updates: Partial<Habit>) => {
    setHabits(prev => prev.map(h => h.id === habitId ? { ...h, ...updates } : h));
    setArchivedHabits(prev => prev.map(h => h.id === habitId ? { ...h, ...updates } : h));
  }, []);

  const hasAttemptedStreakRepair = useRef(false);
  const latestLoad = useRef(0);

  const repairHabitsStreaks = useCallback(async (habitsToRepair: Habit[]) => {
    if (!user || habitsToRepair.length === 0 || hasAttemptedStreakRepair.current) return;

    hasAttemptedStreakRepair.current = true;

    const repaired = await Promise.all(
      habitsToRepair.map(async (habit) => {
        const computedStreak = await calculateStreak(habit.id, user.id, habit.days_of_week);
        const storedStreak = habit.streak || 0;

        if (computedStreak === storedStreak) return null;

        const { error: updateError } = await supabase
          .from('habits')
          .update({ streak: computedStreak })
          .eq('id', habit.id)
          .eq('user_id', user.id);

        if (updateError) {
          console.error(`Unable to repair streak for habit ${habit.id}:`, updateError);
          return null;
        }

        return { habitId: habit.id, streak: computedStreak };
      })
    );

    repaired.filter(Boolean).forEach((item) => {
      if (!item) return;
      updateHabitInLists(item.habitId, { streak: item.streak });
    });
  }, [user, updateHabitInLists]);

  const fetchHabits = async (dateToUse: Date = selectedDate) => {
    if (!user) return;
    const requestId = ++latestLoad.current;
    setIsLoading(true);
    setLoadError(false);
    try {
      const targetDate = toLocalDateKey(dateToUse);
      const { data, error } = await supabase
        .from('habits')
        .select('*')
        .eq('user_id', user.id)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false });

      if (error) throw error;

      const habitIds = (data || []).map((habit) => habit.id);




      const oneYearAgo = toLocalDateKey(subDays(new Date(), 366));

      const { data: completions, error: completionsError } = await supabase
        .from('habit_completions')
        .select('habit_id, completed_date')
        .eq('user_id', user.id)
        .in('habit_id', habitIds.length > 0 ? habitIds : ['00000000-0000-0000-0000-000000000000'])
        .gte('completed_date', oneYearAgo)
        .order('completed_date', { ascending: false });

      if (completionsError) throw completionsError;

      const completionsByHabitAndDate = new Set(
        (completions || []).map((completion) => `${completion.habit_id}:${completion.completed_date}`)
      );
      const streakMap = calculateHabitStreakMap(
        (data || []).map((habit) => ({ id: habit.id, days_of_week: habit.days_of_week })),
        completions || [],
      );


      const totalCountsEntries = await Promise.all(
        habitIds.map(async (id) => {
          const { count } = await supabase
            .from('habit_completions')
            .select('*', { count: 'exact', head: true })
            .eq('user_id', user.id)
            .eq('habit_id', id);
          return [id, count ?? 0] as const;
        })
      );
      const totalCountsMap = Object.fromEntries(totalCountsEntries);

      const habitsWithCompletion = (data || []).map((habit) => {
        const normalizedDaysOfWeek = normalizeDaysOfWeek(habit.days_of_week);
        const selectedDay = dateToUse.getDay();
        const shouldShowForDate = !normalizedDaysOfWeek || normalizedDaysOfWeek.includes(selectedDay);

        return {
          ...habit,
          streak: streakMap[habit.id] ?? 0,
          total_completions: totalCountsMap[habit.id] ?? 0,
          frequency: habit.frequency as 'daily' | 'weekly' | 'monthly',
          days_of_week: normalizedDaysOfWeek ?? undefined,
          is_completed_today: completionsByHabitAndDate.has(`${habit.id}:${targetDate}`),
          should_show_today: shouldShowForDate
        };
      });


      const active = habitsWithCompletion.filter(h => !h.is_archived && (showAll || h.should_show_today));
      const archived = habitsWithCompletion.filter(h => h.is_archived);
      
      const normalizedActive = active.map(({ should_show_today, ...habit }) => habit as Habit);
      const normalizedArchived = archived.map(({ should_show_today, ...habit }) => habit as Habit);

      if (requestId !== latestLoad.current) return;
      setHabits(normalizedActive);
      setArchivedHabits(normalizedArchived);

      if (isViewingToday) {
        void repairHabitsStreaks([...(normalizedActive || []), ...(normalizedArchived || [])]);
      }
    } catch {
      if (requestId === latestLoad.current) setLoadError(true);
    } finally {
      if (requestId === latestLoad.current) setIsLoading(false);
    }
  };

  useEffect(() => {
    hasAttemptedStreakRepair.current = false;
  }, [user?.id]);

  useEffect(() => {
    todayStr.current = toLocalDateKey(new Date());
    void fetchHabits();
    return () => { latestLoad.current += 1; };
  }, [user, selectedDate, showAll]);

  const handleEdit = (habit: Habit) => { setEditingHabit(habit); setIsEditModalOpen(true); };
  const requestDelete = (habitId: string) => { setHabitToDelete(habitId); setIsDeleteDialogOpen(true); };

  const confirmDelete = async () => {
    if (!user || !habitToDelete) return;
    try {
      const { error } = await supabase.from('habits').delete().eq('id', habitToDelete).eq('user_id', user.id);
      if (error) throw error;
      sound.playDelete();
      toast.success('Habitude supprimée !');
      fetchHabits();
    } catch (error) {
      console.error('Error deleting habit:', error);
      toast.error('Erreur lors de la suppression de l\'habitude');
    } finally {
      setIsDeleteDialogOpen(false);
      setHabitToDelete(null);
    }
  };

  const toggleArchive = async (habitId: string, isArchived: boolean) => {
    if (!user) return;
    try {
      const { error } = await supabase
        .from('habits')
        .update({ is_archived: !isArchived })
        .eq('id', habitId)
        .eq('user_id', user.id);
      if (error) throw error;
      toast.success(isArchived ? 'Habitude restaurée !' : 'Habitude archivée !');
      fetchHabits();
    } catch (error) {
      console.error('Error toggling archive:', error);
      toast.error('Erreur lors de l\'archivage');
    }
  };

  const toggleHabitCompletion = async (habitId: string, isCompleted: boolean) => {
    if (!user) return;
    const currentSelectedDate = new Date(selectedDate);
    const targetDate = toLocalDateKey(currentSelectedDate);

    const habit = habits.find(h => h.id === habitId) || archivedHabits.find(h => h.id === habitId);
    const normalizedDaysOfWeek = normalizeDaysOfWeek(habit?.days_of_week);
    if (normalizedDaysOfWeek && normalizedDaysOfWeek.length > 0) {
      const selectedDay = currentSelectedDate.getDay();
      if (!normalizedDaysOfWeek.includes(selectedDay)) {
        sound.playError();
        toast.error("Cette habitude n'est pas prévue pour cette date");
        return;
      }
    }


    const previousTotal = habit?.total_completions ?? 0;
    const nextTotal = Math.max(0, isCompleted ? previousTotal - 1 : previousTotal + 1);

    updateHabitInLists(habitId, {
      is_completed_today: !isCompleted,
      total_completions: nextTotal
    });

    try {
      if (isCompleted) {

        const { error: deleteError } = await supabase
          .from('habit_completions')
          .delete()
          .eq('habit_id', habitId)
          .eq('user_id', user.id)
          .eq('completed_date', targetDate);
        if (deleteError) throw deleteError;

        sound.playUncomplete();


        const newStreak = await calculateStreak(habitId, user.id, normalizedDaysOfWeek);
        await supabase.from('habits').update({ streak: newStreak }).eq('id', habitId).eq('user_id', user.id);
        updateHabitInLists(habitId, { streak: newStreak });

        toast.info("L'habitude n'est plus marquée comme faite.");
      } else {

        const { error } = await supabase
          .from('habit_completions')
          .upsert(
            { habit_id: habitId, user_id: user.id, completed_date: targetDate },
            { onConflict: 'habit_id,user_id,completed_date', ignoreDuplicates: true }
          );
        if (error) throw error;

        sound.playComplete();


        const newStreak = await calculateStreak(habitId, user.id, normalizedDaysOfWeek);
        const completedAt = new Date().toISOString();
        await supabase.from('habits').update({ 
          last_completed_at: completedAt, 
          streak: newStreak 
        }).eq('id', habitId).eq('user_id', user.id);
        updateHabitInLists(habitId, {
          streak: newStreak,
          last_completed_at: completedAt
        });




        if (newStreak > 0 && newStreak % 7 === 0) {
          sound.playStreakMilestone();
        }

        toast.success('Habitude complétée !');
      }


      const updatedHabits = habits.map(h => h.id === habitId ? { ...h, is_completed_today: !isCompleted } : h);
      const allDone = updatedHabits.length > 0 && updatedHabits.every(h => h.is_completed_today);
      if (allDone && !isCompleted) {
        setTimeout(() => sound.playSuccess(), 300);
      }
    } catch (error) {
      console.error('Error toggling habit completion:', error);

      updateHabitInLists(habitId, {
        is_completed_today: isCompleted,
        total_completions: habit?.total_completions
      });
      sound.playError();
      toast.error("Erreur lors de la mise à jour de l'habitude");
    }
  };

  const handleCreateSuccess = () => { 
    setIsCreateModalOpen(false); 
    sound.playCreate();
    fetchHabits(); 
  };
  const handleEditSuccess = () => { setIsEditModalOpen(false); setEditingHabit(null); fetchHabits(); };

  const handleReorder = async (reorderedHabits: Habit[]) => {
    if (activeTab === "active") setHabits(reorderedHabits);
    else setArchivedHabits(reorderedHabits);

    try {
      const updates = reorderedHabits.map((habit, index) => 
        supabase.from('habits').update({ sort_order: index }).eq('id', habit.id).eq('user_id', user?.id)
      );
      await Promise.all(updates);
    } catch (error) {
      console.error('Error saving habit order:', error);
      toast.error("Erreur lors de la sauvegarde de l'ordre");
      fetchHabits();
    }
  };

  const currentHabits = activeTab === "active" ? habits : archivedHabits;
  const recentDates = Array.from({ length: 7 }, (_, index) => subDays(new Date(), 6 - index));
  const chooseDate = (date: Date) => {
    setSelectedDate(date);
    setShowAll(false);
    setDatePickerOpen(false);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="space-y-4">
        <div className="page-intro flex items-center justify-between">
          <div className="space-y-1">
            <h1 className="page-title">Habitudes</h1>
          </div>
          <Button onClick={() => setIsCreateModalOpen(true)} className="gap-2">
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nouvelle habitude
          </Button>
        </div>
        <section className="panel space-y-3 p-3 sm:p-4" aria-label="Jour et progression">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-base font-semibold capitalize">
                {isViewingToday ? "Aujourd’hui" : format(selectedDate, "EEEE d MMMM", { locale: fr })}
              </h2>
              {habits.length > 0 && !isLoading && !loadError && (
                <div className="mt-1 flex items-center gap-3">
                  <span className="text-xs text-muted-foreground">{completedToday}/{habits.length} faites</span>
                  <Progress aria-label="Habitudes faites" value={completionRate} className="h-1.5 w-16 sm:w-24" />
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              aria-pressed={showAll}
              onClick={() => setShowAll(v => !v)}
            >
              Toutes les habitudes
            </Button>
            <Popover open={datePickerOpen} onOpenChange={setDatePickerOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" aria-label="Choisir une date">
                  <CalendarIcon className="h-4 w-4" aria-hidden="true" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="end">
                <Calendar
                  mode="single"
                  selected={selectedDate}
                  onSelect={(date) => date && chooseDate(date)}
                  initialFocus
                  locale={fr}
                  disabled={(date) => date > new Date()}
                />
              </PopoverContent>
            </Popover>
            </div>
          </div>
          <div className="habit-days" role="group" aria-label="Sept derniers jours">
            {recentDates.map((date) => {
              const key = toLocalDateKey(date);
              return (
                <button key={key} type="button" aria-label={format(date, "EEEE d MMMM", { locale: fr })} aria-pressed={!showAll && key === toLocalDateKey(selectedDate)} onClick={() => chooseDate(date)}>
                  <span className="capitalize">{format(date, "EEE", { locale: fr })}</span>
                  <strong className="text-sm">{date.getDate()}</strong>
                </button>
              );
            })}
          </div>
        </section>

        {/* Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="active" className="flex items-center gap-2">
              <Target className="h-4 w-4" />
              {showAll ? "Actives" : "Prévues"}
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
                {loadError ? (
                  <div className="panel space-y-3 p-5" role="alert">
                    <p>Les habitudes n’ont pas pu être chargées.</p>
                    <Button variant="outline" onClick={() => void fetchHabits()}>Réessayer</Button>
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
                    <h3 className="mb-3 text-base font-semibold">{activeTab === "archived" ? "Aucune habitude archivée" : showAll ? "Aucune habitude active" : "Aucune habitude prévue ce jour"}</h3>
                    {activeTab === "active" && (
                      <Button onClick={() => setIsCreateModalOpen(true)} size="sm" className="rounded-xl">
                        <Plus className="h-4 w-4 mr-2" />Ajouter une habitude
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
                    onRefresh={fetchHabits}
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

      <Dialog open={isCreateModalOpen} onOpenChange={setIsCreateModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouvelle habitude</DialogTitle>
            <DialogDescription>Choisissez l’action à répéter et les jours prévus.</DialogDescription>
          </DialogHeader>
          <CreateHabitForm onSuccess={handleCreateSuccess} />
        </DialogContent>
      </Dialog>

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
