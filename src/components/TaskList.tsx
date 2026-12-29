import { useState, type ComponentProps } from "react";
import { CalendarDays, ChevronDown, Ellipsis, Pencil, Timer, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { describeTaskDate, formatTaskDate, parisDateKey } from "@/lib/task-planning";
import { cn } from "@/lib/utils";
import type { Task } from "@/types";
import { SubtaskList } from "./SubtaskList";

type Subtasks = ComponentProps<typeof SubtaskList>["subtasks"];

interface TaskListProps {
  tasks: Task[];
  busy: boolean;
  onEdit: (task: Task) => void;
  onDelete: (id: string) => void;
  onToggleComplete: (id: string, completed: boolean) => void;
  subtasks: Record<string, Subtasks>;
  onRefreshSubtasks: () => void;
}

export default function TaskList({
  tasks, busy, onEdit, onDelete, onToggleComplete, subtasks, onRefreshSubtasks,
}: TaskListProps) {
  const [expandedTasks, setExpandedTasks] = useState<Set<string>>(() => new Set());
  const today = parisDateKey(new Date());
  const toggleExpanded = (id: string) => setExpandedTasks((current) => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  return (
    <ul className="panel divide-y" aria-label="Liste des tâches">
      {tasks.map((task,index) => {
        const children = subtasks[task.id] ?? [];
        const expanded = expandedTasks.has(task.id);
        const date = describeTaskDate(task.due_date, today);
        const checked = children.filter((subtask) => subtask.completed).length;
        const checkLabel = (task.completed ? "Rouvrir : " : "Terminer : ") + task.title;

        return (
          <li key={task.id} className="task-row" style={{animationDelay:Math.min(index,6)*30+"ms"}}>
            <label className="task-checkbox" title={checkLabel}>
              <Checkbox checked={task.completed} disabled={busy} onCheckedChange={() => onToggleComplete(task.id, task.completed)} />
              <span className="sr-only">{checkLabel}</span>
            </label>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold">
                <button type="button" className={cn("task-title", task.completed && "text-muted-foreground line-through")} onClick={() => onEdit(task)}>
                  {task.title}
                </button>
              </h3>
              {task.description && <p className="mb-1 line-clamp-2 break-words text-sm text-muted-foreground">{task.description}</p>}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className={cn("inline-flex items-center gap-1.5 text-xs", date.overdue && !task.completed ? "font-medium text-destructive" : "text-muted-foreground")}>
                  <CalendarDays size={13} aria-hidden="true" />
                  {task.completed && date.overdue ? formatTaskDate(task.due_date) : date.label}
                </span>
                {task.priority === "high" && <span className="task-priority">Priorité haute</span>}
                {task.priority === "low" && <span className="text-xs text-muted-foreground">Priorité basse</span>}
                <button type="button" className="task-subtasks" aria-expanded={expanded} onClick={() => toggleExpanded(task.id)}>
                  {children.length ? checked + "/" + children.length + " sous-tâches" : "Sous-tâches"}
                  <ChevronDown size={13} aria-hidden="true" />
                </button>
              </div>
              {expanded && (
                <div className="mt-2 border-t pt-3">
                  <SubtaskList taskId={task.id} subtasks={children} onRefresh={onRefreshSubtasks} />
                </div>
              )}
            </div>
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={"Actions pour " + task.title} className="shrink-0">
                  <Ellipsis size={19} aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => onEdit(task)} className="gap-2">
                  <Pencil size={15} aria-hidden="true" /> Modifier
                </DropdownMenuItem>
                {!task.completed && (
                  <DropdownMenuItem asChild className="gap-2">
                    <Link to="/focus" state={{ taskTitle: task.title }}>
                      <Timer size={15} aria-hidden="true" /> Se concentrer sur cette tâche
                    </Link>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={() => onDelete(task.id)} className="gap-2 text-destructive" disabled={busy}>
                  <Trash2 size={15} aria-hidden="true" /> Supprimer
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
        );
      })}
    </ul>
  );
}
