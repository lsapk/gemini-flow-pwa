import { useId, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { useAIItemAssistant } from "@/hooks/useAIItemAssistant";
import { supabase } from "@/integrations/supabase/client";
import { parisDateKey, taskDateKey } from "@/lib/task-planning";
import type { Task } from "@/types";

type PreviewTask = { title: string; priority: Task["priority"]; due_date: string | null };
interface CreateTaskFormProps {
  onSuccess: () => void;
  task?: Task | null;
  onPreviewCreate?: (task: PreviewTask) => void;
}

export default function CreateTaskForm(props: CreateTaskFormProps) {
  return <TaskFields key={props.task?.id ?? "new"} {...props} />;
}

function TaskFields({ onSuccess, task, onPreviewCreate }: CreateTaskFormProps) {
  const fieldId = useId();
  const today = parisDateKey(new Date());
  const [title, setTitle] = useState(task?.title ?? "");
  const [description, setDescription] = useState(task?.description ?? "");
  const [priority, setPriority] = useState<Task["priority"]>(task?.priority ?? "medium");
  const [dueDate, setDueDate] = useState(taskDateKey(task?.due_date) ?? "");
  const [linkedGoalId, setLinkedGoalId] = useState(task?.linked_goal_id ?? "");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { user } = useAuth();
  const { suggest, isLoading: isAILoading } = useAIItemAssistant();
  const goalsQuery = useQuery({
    queryKey: ["task-goal-options", user?.id],
    enabled: Boolean(user && !onPreviewCreate),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("goals")
        .select("id,title")
        .eq("user_id", user!.id)
        .eq("completed", false)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const goals = goalsQuery.data ?? [];
  const currentGoalMissing = linkedGoalId && !goals.some((goal) => goal.id === linkedGoalId);

  const handleAISuggest = async () => {
    if (!title.trim()) return;
    const result = await suggest({ type: "task", title: title.trim() });
    if (result && "priority" in result) {
      if (result.description) setDescription(result.description);
      if (result.priority) setPriority(result.priority);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!title.trim() || isSubmitting || isAILoading) return;
    const fields = { title: title.trim(), priority, due_date: dueDate || null };
    if (onPreviewCreate) {
      onPreviewCreate(fields);
      onSuccess();
      return;
    }
    if (!user) return;
    setIsSubmitting(true);
    try {
      const taskData = {
        ...fields,
        description: description.trim() || null,
        user_id: user.id,
        linked_goal_id: linkedGoalId || null,
      };
      const { error } = task
        ? await supabase.from("tasks").update(taskData).match({ id: task.id, user_id: user.id }).select("id").single()
        : await supabase.from("tasks").insert(taskData);
      if (error) throw error;
      toast.success(task ? "Tâche modifiée." : "Tâche créée.");
      onSuccess();
    } catch {
      toast.error("La tâche n’a pas pu être enregistrée. Réessayez.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor={fieldId + "-title"}>Titre</Label>
        <Input id={fieldId + "-title"} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Ex. préparer le prochain TD" required />
      </div>
      <div className="space-y-2">
        <Label htmlFor={fieldId + "-date"}>Échéance <span className="font-normal text-muted-foreground">(facultatif)</span></Label>
        <div className="flex flex-wrap gap-2">
          <Input className="w-full min-w-0 sm:flex-1" id={fieldId + "-date"} type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
          <Button type="button" size="sm" variant="outline" aria-pressed={dueDate === today} onClick={() => setDueDate(today)}>Aujourd’hui</Button>
          {dueDate && <Button type="button" size="sm" variant="ghost" onClick={() => setDueDate("")}>Effacer</Button>}
        </div>
      </div>
      <details className="task-details" open={task ? true : undefined}>
        <summary><span>Détails de la tâche</span><ChevronDown size={16} aria-hidden="true" /></summary>
        <div className="space-y-4 p-3 pt-1">
          <div className="space-y-2">
            <Label htmlFor={fieldId + "-priority"}>Priorité</Label>
            <select id={fieldId + "-priority"} value={priority} onChange={(event) => setPriority(event.target.value as Task["priority"])} className="task-select w-full">
              <option value="medium">Normale</option>
              <option value="high">Haute</option>
              <option value="low">Basse</option>
            </select>
          </div>
          {!onPreviewCreate && (
            <>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor={fieldId + "-description"}>Description</Label>
                  <Button type="button" size="sm" variant="ghost" onClick={() => void handleAISuggest()} disabled={isAILoading || !title.trim()} className="gap-1.5">
                    {isAILoading ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
                    {isAILoading ? "Génération…" : "Remplir avec l’IA"}
                  </Button>
                </div>
                <Textarea id={fieldId + "-description"} value={description} onChange={(event) => setDescription(event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor={fieldId + "-goal"}>Objectif associé</Label>
                <select id={fieldId + "-goal"} value={linkedGoalId} onChange={(event) => setLinkedGoalId(event.target.value)} className="task-select w-full">
                  <option value="">Aucun objectif</option>
                  {currentGoalMissing && <option value={linkedGoalId}>Objectif actuel</option>}
                  {goals.map((goal) => <option key={goal.id} value={goal.id}>{goal.title}</option>)}
                </select>
                {goalsQuery.isError && <p className="text-sm text-destructive">Les objectifs n’ont pas pu être chargés.</p>}
              </div>
            </>
          )}
        </div>
      </details>
      <Button type="submit" disabled={isSubmitting || isAILoading || !title.trim()} className="w-full">
        {isSubmitting ? "Enregistrement…" : task ? "Enregistrer les modifications" : "Créer la tâche"}
      </Button>
    </form>
  );
}
