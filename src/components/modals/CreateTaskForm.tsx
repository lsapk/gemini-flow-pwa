import React from "react";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { taskDateKey } from "@/lib/task-planning";
import { parisWallTime, toParisInput } from "@/lib/student";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { useAIItemAssistant } from "@/hooks/useAIItemAssistant";
import { Task } from "@/types";
import { Sparkles, Loader2 } from "lucide-react";

interface CreateTaskFormProps {
  onSuccess: () => void;
  task?: Task | null;
}

interface Goal {
  id: string;
  title: string;
}

export default function CreateTaskForm({ onSuccess, task }: CreateTaskFormProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<"high" | "medium" | "low">("medium");
  const [dueDate, setDueDate] = useState("");
  const [repeat, setRepeat] = useState<NonNullable<Task["repeat_interval"]> | "none">("none");
  const [reminder, setReminder] = useState("");
  const [linkedGoalId, setLinkedGoalId] = useState("none");
  const [goals, setGoals] = useState<Goal[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { user } = useAuth();
  const { suggest, isLoading: isAILoading } = useAIItemAssistant();

  const userId = user?.id;
  useEffect(() => {
    setTitle(task?.title ?? "");
    setDescription(task?.description ?? "");
    setPriority(task?.priority ?? "medium");
    setDueDate(taskDateKey(task?.due_date) || "");
    setRepeat(task?.repeat_interval ?? "none");
    setReminder(task?.reminder_at ? toParisInput(task.reminder_at) : "");
    setLinkedGoalId(task?.linked_goal_id ?? "none");
  }, [task]);

  useEffect(() => {
    if (!userId) return;
    let current = true;
    const fetchGoals = async () => {
      const { data, error } = await supabase
        .from("goals")
        .select("id, title, completed")
        .eq("user_id", userId)
        .order("created_at", { ascending: false });
      if (!current) return;
      if (error) {
        toast.error("Impossible de charger les objectifs.");
        return;
      }
      setGoals(data.filter((goal) => !goal.completed || goal.id === task?.linked_goal_id));
    };
    void fetchGoals();
    return () => { current = false; };
  }, [userId, task?.linked_goal_id]);

  const handleAISuggest = async () => {
    if (!title.trim()) {
      toast.error("Entrez d'abord un titre.");
      return;
    }
    const result = await suggest({ type: "task", title });
    if (result && 'priority' in result) {
      if (result.description) setDescription(result.description);
      if (result.priority) setPriority(result.priority);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !title.trim()) return;
    if (!dueDate && (repeat !== "none" || reminder)) {
      toast.error("Choisissez une échéance pour programmer la tâche.");
      return;
    }

    setIsSubmitting(true);
    try {
      const taskData = {
        title: title.trim(),
        description: description.trim() || null,
        priority,
        due_date: dueDate === taskDateKey(task?.due_date) ? task?.due_date ?? null : dueDate || null,
        repeat_interval: repeat === "none" ? null : repeat,
        reminder_at: reminder
          ? reminder === (task?.reminder_at ? toParisInput(task.reminder_at) : "")
            ? task?.reminder_at ?? null
            : parisWallTime(reminder)
          : null,
        repeat_anchor_day: dueDate === taskDateKey(task?.due_date) && repeat === task?.repeat_interval
          ? task?.repeat_anchor_day ?? null : null,
        user_id: user.id,
        linked_goal_id: linkedGoalId === "none" ? null : linkedGoalId,
      };

      let error;
      if (task) {
        // Ensure we are updating the correct row and only for the current user
        const { error: updateError } = await supabase
          .from('tasks')
          .update(taskData)
          .match({ id: task.id, user_id: user.id }).select("id").single();
        error = updateError;
      } else {
        ({ error } = await supabase
          .from('tasks')
          .insert(taskData));
      }

      if (error) throw error;



      toast.success(task ? 'Tâche modifiée !' : 'Tâche créée !');
      onSuccess();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erreur lors de la sauvegarde de la tâche");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="title">Titre *</Label>
        <Input
          id="title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Nom de votre tâche"
          required
        />
      </div>
      
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="description">Description</Label>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleAISuggest}
            disabled={isAILoading || !title.trim()}
            className="h-7 gap-1.5 text-xs text-primary hover:text-primary/80"
          >
            {isAILoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {isAILoading ? "Génération..." : "✨ Remplir avec l'IA"}
          </Button>
        </div>
        {isAILoading ? (
          <div className="space-y-2">
            <Skeleton className="h-20 w-full rounded-xl" />
          </div>
        ) : (
          <Textarea
            id="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Description de votre tâche (optionnel)"
          />
        )}
      </div>
      
      <div className="space-y-2">
        <Label htmlFor="priority">Priorité *</Label>
        {isAILoading ? (
          <Skeleton className="h-10 w-full rounded-xl" />
        ) : (
          <Select value={priority} onValueChange={(value: "high" | "medium" | "low") => setPriority(value)} required>
            <SelectTrigger>
              <SelectValue placeholder="Sélectionner une priorité" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="high">Haute</SelectItem>
              <SelectItem value="medium">Moyenne</SelectItem>
              <SelectItem value="low">Basse</SelectItem>
            </SelectContent>
          </Select>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="dueDate">Date d'échéance</Label>
        <Input
          id="dueDate"
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
        />
      </div>
      {(dueDate || repeat !== "none" || reminder) && (
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-2 text-sm font-medium">Planification</legend>
          <div className="space-y-2">
            <Label htmlFor="task-repeat">Répétition</Label>
            <Select value={repeat} onValueChange={(value: typeof repeat) => setRepeat(value)}>
              <SelectTrigger id="task-repeat"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Une seule fois</SelectItem>
                <SelectItem value="daily">Chaque jour</SelectItem>
                <SelectItem value="weekly">Chaque semaine</SelectItem>
                <SelectItem value="monthly">Chaque mois</SelectItem>
              </SelectContent>
            </Select>
            {repeat !== "none" && <p className="text-xs text-muted-foreground">La prochaine occurrence est créée à la validation de celle-ci.</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="task-reminder">Rappel dans Deepflow (heure de Paris)</Label>
            <Input id="task-reminder" type="datetime-local" value={reminder} onChange={(event) => setReminder(event.target.value)} />
            <p className="text-xs text-muted-foreground">Le rappel s’affiche quand votre espace est ouvert.</p>
          </div>
        </fieldset>
      )}

      <div className="space-y-2">
        <Label htmlFor="linked_goal">Lier à un objectif</Label>
        <Select value={linkedGoalId} onValueChange={setLinkedGoalId}>
          <SelectTrigger>
            <SelectValue placeholder="Choisir un objectif (optionnel)" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Aucun objectif</SelectItem>
            {goals.map((goal) => (
              <SelectItem key={goal.id} value={goal.id}>
                {goal.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>



      
      <Button type="submit" disabled={isSubmitting || !title.trim()} className="w-full">
        {isSubmitting ? "Sauvegarde..." : task ? "Modifier la tâche" : "Créer la tâche"}
      </Button>
    </form>
  );
}
