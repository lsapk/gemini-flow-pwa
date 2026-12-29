import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardList, Plus, Search, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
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
import CreateTaskForm from "@/components/modals/CreateTaskForm";
import TaskList from "@/components/TaskList";
import { planTasks } from "@/lib/task-planning";
import { readAllPages } from "@/lib/pagination";
import type { Task } from "@/types";
import { toast } from "sonner";
const filters = [
  { key: "pending", label: "À faire" },
  { key: "today", label: "Aujourd’hui" },
  { key: "overdue", label: "En retard" },
  { key: "completed", label: "Terminées" },
  { key: "all", label: "Toutes" },
];
export default function Tasks() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState<Task | null>(null),
    [dialog, setDialog] = useState(false),
    [deleting, setDeleting] = useState<string | null>(null),
    [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const status = filters.some((f) => f.key === params.get("status"))
    ? params.get("status")!
    : "pending";
  const sort = params.get("sort") || "due",
    search = params.get("q") || "";
  const setFilter = (key: string, value: string) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  const query = useQuery({
    queryKey: ["tasks", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const rows = await readAllPages((from, to) =>
        supabase
          .from("tasks")
          .select("*")
          .eq("user_id", user!.id)
          .order("id")
          .range(from, to),
      );
      return rows.map((task) => ({
        ...task,
        priority: task.priority || "medium",
      })) as Task[];
    },
  });
  const tasks = query.data || [];
  const subtaskQuery = useQuery({
    queryKey: ["subtasks", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const rows = await readAllPages((from, to) =>
        supabase
          .from("subtasks")
          .select("*")
          .eq("user_id", user!.id)
          .order("sort_order")
          .order("id")
          .range(from, to),
      );
      return rows.reduce(
        (groups, subtask) => {
          (groups[subtask.parent_task_id] ||= []).push(subtask);
          return groups;
        },
        {} as Record<string, typeof rows>,
      );
    },
  });
  const refresh = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["tasks", user?.id] }),
      client.invalidateQueries({ queryKey: ["subtasks", user?.id] }),
      client.invalidateQueries({ queryKey: ["overview", user?.id] }),
    ]);
  };
  const toggle = async (id: string, completed: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await supabase
        .from("tasks")
        .update({ completed: !completed, updated_at: new Date().toISOString() })
        .eq("id", id)
        .eq("user_id", user!.id)
        .select("id")
        .single();
      if (result.error) throw result.error;
      await refresh();
    } catch {
      toast.error("La tâche n’a pas pu être modifiée. Réessayez.");
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!deleting || busy) return;
    setBusy(true);
    try {
      const result = await supabase
        .from("tasks")
        .delete()
        .eq("id", deleting)
        .eq("user_id", user!.id)
        .select("id")
        .single();
      if (result.error) throw result.error;
      setDeleting(null);
      toast.success("Tâche supprimée.");
      await refresh();
    } catch {
      toast.error("La tâche n’a pas pu être supprimée. Réessayez.");
    } finally {
      setBusy(false);
    }
  };
  const visible = planTasks(tasks, { status, sort, search });
  const count = visible.length + (visible.length === 1 ? " tâche" : " tâches");
  const openNew = () => {
    setEditing(null);
    setDialog(true);
  };
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="page-intro flex flex-wrap items-end justify-between gap-4">
        <h1 className="page-title">Tâches</h1>
        <Button onClick={openNew} className="gap-2">
          <Plus size={16} />
          Nouvelle tâche
        </Button>
      </div>
      <div className="task-toolbar">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Filtrer les tâches"
          >
            {filters.map((filter) => (
              <Button
                key={filter.key}
                size="sm"
                variant={status === filter.key ? "secondary" : "ghost"}
                aria-pressed={status === filter.key}
                onClick={() => setFilter("status", filter.key)}
                className="text-sm"
              >
                {filter.label}
              </Button>
            ))}
          </div>
          {!query.isLoading && !query.isError && <span role="status" className="text-sm text-muted-foreground">{count}</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1">
            <Search
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              aria-label="Rechercher une tâche"
              placeholder="Rechercher une tâche…"
              value={search}
              onChange={(event) => setFilter("q", event.target.value)}
              className="min-w-40 pl-9 pr-10"
            />
            {search && (
              <button type="button" aria-label="Effacer la recherche" className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground" onClick={() => setFilter("q", "")}>
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </div>
          <select
            aria-label="Trier les tâches"
            value={sort}
            onChange={(event) => setFilter("sort", event.target.value)}
            className="task-select max-w-full"
          >
            <option value="due">Échéance puis priorité</option>
            <option value="priority">Priorité puis échéance</option>
            <option value="recent">Plus récentes</option>
          </select>
        </div>
      </div>
      {query.isError ? (
        <div role="alert" className="panel p-6">
          <p>Les tâches n’ont pas pu être chargées.</p>
          <Button
            variant="outline"
            className="mt-3"
            onClick={() => void query.refetch()}
          >
            Réessayer
          </Button>
        </div>
      ) : query.isLoading ? (
        <p role="status" className="panel p-6 text-muted-foreground">Chargement des tâches…</p>
      ) : visible.length === 0 ? (
        <div className="panel empty-state">
          <ClipboardList size={28} aria-hidden="true" />
          <p className="mb-4 text-sm font-medium">{search.trim() ? "Aucune tâche ne correspond à la recherche." : "Aucune tâche dans cette vue."}</p>
          {search.trim() ? (
            <Button variant="outline" onClick={() => setFilter("q", "")}>Effacer la recherche</Button>
          ) : status === "pending" || status === "all" ? (
            <Button variant="outline" onClick={openNew}>Ajouter une tâche</Button>
          ) : (
            <Button variant="outline" onClick={() => setFilter("status", "all")}>Voir toutes les tâches</Button>
          )}
        </div>
      ) : (
        <TaskList
          tasks={visible}
          busy={busy}
          onEdit={(task) => {
            setEditing(task);
            setDialog(true);
          }}
          onDelete={setDeleting}
          onToggleComplete={toggle}
          subtasks={subtaskQuery.data || {}}
          onRefreshSubtasks={() => void refresh()}
        />
      )}
      {subtaskQuery.isError && (
        <p role="alert" className="text-sm text-destructive">
          Les sous-tâches ne sont pas disponibles. Rechargez la page pour
          réessayer.
        </p>
      )}
      <Dialog
        open={dialog || params.get("new") === "1"}
        onOpenChange={(open) => {
          setDialog(open);
          if (!open && params.has("new")) setFilter("new", "");
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editing ? "Modifier la tâche" : "Nouvelle tâche"}
            </DialogTitle>
            <DialogDescription>
              Le titre suffit pour enregistrer la tâche.
            </DialogDescription>
          </DialogHeader>
          <CreateTaskForm
            task={editing}
            onSuccess={() => {
              setDialog(false);
              if (params.has("new")) setFilter("new", "");
              void refresh();
            }}
          />
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer cette tâche ?</AlertDialogTitle>
            <AlertDialogDescription>
              La tâche et ses sous-tâches seront supprimées définitivement.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                void remove();
              }}
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
