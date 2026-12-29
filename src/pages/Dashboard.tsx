import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import HomeAgent from "@/components/HomeAgent";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Check, ChevronLeft, ChevronRight, Play, Plus, Timer, CircleCheck } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { parisDateKey, planTasks, taskDateKey } from "@/lib/task-planning";
import { readAllPages } from "@/lib/pagination";

export interface OverviewTask {
  id: string;
  title: string;
  priority: string | null;
  due_date: string | null;
  completed: boolean;
}

export interface OverviewData {
  tasks: OverviewTask[];
  focusMinutes: number;
  habitCount: number;
  week: number[];
}

const emptyOverview: OverviewData = {
  tasks: [],
  focusMinutes: 0,
  habitCount: 0,
  week: [0, 0, 0, 0, 0, 0, 0],
};

const dateLabel = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris",
  weekday: "long",
  day: "numeric",
  month: "long",
});

export function DashboardView({
  data,
  name,
  preview = false,
  userId,
  onCreate,
  onToggle,
  savingTaskId,
}: {
  data: OverviewData;
  name: string;
  preview?: boolean;
  userId?: string;
  onCreate?: (title: string, day: string) => Promise<void>;
  onToggle: (task: OverviewTask) => void;
  savingTaskId?: string | null;
}) {
  const now = new Date();
  const today = parisDateKey(now);
  const [picked, pick] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const selected = picked || today;
  const reduced = useReducedMotion();
  const [anchor, setAnchor] = useState(today);
  function shiftWeek(delta: number) {
    setAnchor(offset(delta,anchor));
    pick(offset(delta));
  }
  const offset = (days: number, base = selected) => {
    const date = new Date(base + "T12:00:00Z");
    date.setUTCDate(date.getUTCDate() + days);
    return parisDateKey(date);
  };
  const daily = data.tasks.filter(task => taskDateKey(task.due_date) === selected);
  const pending = planTasks(data.tasks, { status: "pending", search: "", sort: "due", now });
  const active = pending.filter(task => taskDateKey(task.due_date) === selected);
  const remaining = selected === today ? pending.filter(task => !task.due_date || (taskDateKey(task.due_date) ?? today) < today) : [];
  const first = active[0] ?? remaining[0];
  const done = daily.length - active.length;
  const percent = daily.length ? Math.round(done / daily.length * 100) : 0;
  const days = Array.from({length: 15}, (_, i) => offset(i - 3,anchor));
  const shortDay = new Intl.DateTimeFormat("fr-FR", { weekday: "short", timeZone: "Europe/Paris" });
  const caption = selected === today ? "Aujourd’hui" : dateLabel.format(new Date(selected));
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft.trim() || !onCreate || busy) return;
    setBusy(true);
    try {
      await onCreate(draft.trim(), selected);
      setDraft("");
    } catch {
      toast.error("Ajout impossible. Votre texte est conservé.");
    } finally { setBusy(false); }
  };

  return <div className="polar">
    <header>
      <p>{dateLabel.format(now)}</p>
      <h1>Bonjour {name}</h1>
      {userId ? <HomeAgent key={userId} userId={userId} day={selected}/> : <form className="ice capture" onSubmit={submit}>
        {preview ? <Plus size={19} aria-hidden /> : <Link to="/tasks?new=1" aria-label="Nouvelle tâche" title="Nouvelle tâche"><Plus size={19} aria-hidden /></Link>}
        <input aria-label="Nouvelle tâche" value={draft} onChange={event => setDraft(event.target.value)}
          disabled={busy} maxLength={200} required placeholder={selected === today ? "Que veux-tu faire aujourd’hui ?" : "Prévoir une tâche pour le " + caption} />
        <button disabled={busy || !draft.trim()}>{busy ? "Ajout…" : "Ajouter"}</button>
      </form>}
      {!preview && <nav aria-label="Raccourcis" className="flow-links compact-shortcuts"><Link to="/calendar">Calendrier</Link><Link to="/habits">Habitudes</Link><Link to="/student">Études</Link></nav>}
      {preview && <small>Aperçu interactif · Les exemples sont réinitialisés au rechargement.</small>}
    </header>
    <div className="polar-space" />
    <div className="widgets">
      <section className="ice agenda">
        <h2 aria-live="polite"><Link to="/tasks" aria-label={caption}><span className="day-fade"><AnimatePresence initial={false}>
            <motion.span key={selected} initial={{opacity:reduced?1:0}} animate={{opacity:1}}
              transition={{type:"tween",duration:reduced?0:0.2,ease:"easeOut"}}
              exit={{opacity:0,transition:{duration:reduced?0:0.16}}}>{caption}</motion.span>
          </AnimatePresence></span> <ArrowUpRight size={14}/></Link><small>{done} / {daily.length}</small></h2>
        <div className="entries" key={selected}>
          {[...active, ...daily.filter(t => t.completed), ...remaining].map(task =>
            <button type="button" key={task.id} disabled={task.completed || !!savingTaskId}
              aria-label={(task.completed ? "Terminée : " : "Terminer : ") + task.title}
              onClick={() => onToggle(task)}>
              <i>{task.completed && <Check size={12}/>}</i>
              <span>{task.title}</span>
              {remaining.includes(task) && <small>{task.due_date ? "En retard" : "Sans date"}</small>}
            </button>)}
          {!daily.length && !remaining.length && <p>Rien de prévu. Ajoute une tâche ci-dessus.</p>}
        </div>
      </section>
      <section className="ice session">
        <h2><Timer size={17}/> Concentration</h2>
        <strong>{first?.title || "Session libre"}</strong>
        <Link className="mint" to="/focus" state={{ taskTitle: first?.title }}><Play size={13} fill="currentColor"/> Démarrer</Link>
      </section>
      <section className="ice stats">
        <h2><Link to="/analysis">7 derniers jours <ArrowUpRight size={14}/></Link></h2>
        <strong>{Math.floor(data.focusMinutes / 60)} h {String(data.focusMinutes % 60).padStart(2,"0")}</strong>
        <div className="spark">{data.week.map((minutes,i) => {
          const day = new Date(today + "T12:00:00Z");
          day.setUTCDate(day.getUTCDate() + i - 6);
          return <div key={i} title={dateLabel.format(day) + " · " + minutes + " min"}>
            <i style={{height: 3 + minutes / Math.max(1,...data.week) * 36}}/>
            {shortDay.format(day)[0]}
          </div>;
        })}</div>
      </section>
      <section className="ice balance">
        <div>
          <h2>Progression</h2>
          <p>{active.length} à faire ce jour</p>
          <Link to="/habits"><CircleCheck size={15}/> {data.habitCount} habitude{data.habitCount !== 1 && "s"}</Link>
        </div>
        <div className="orbit" style={{background: "conic-gradient(#84ffdb " + percent + "%, #ffffff24 0)"}}>
          <b>{daily.length ? percent + "%" : "—"}</b>
        </div>
      </section>
    </div>
    <nav className="ice horizon" aria-label="Planifier par jour">
      <button aria-label="Semaine précédente" onClick={()=>shiftWeek(-7)}><ChevronLeft size={17}/></button>
      {days.map(day => <button key={day} aria-label={dateLabel.format(new Date(day))}
        aria-pressed={day === selected} data-today={day === today} onClick={()=>pick(day)}>
        {day===selected && <motion.span className="selected-date" aria-hidden layoutId={reduced ? undefined : "dashboard-day"} transition={{type:"tween",duration:reduced?0:0.22,ease:"easeInOut"}}/>}
        {shortDay.format(new Date(day)).replace(".","")}<b>{Number(day.slice(-2))}</b>
        <i>{data.tasks.some(t=>taskDateKey(t.due_date)===day && !t.completed) ? "•" : ""}</i>
      </button>)}
      <button aria-label="Semaine suivante" onClick={()=>shiftWeek(7)}><ChevronRight size={17}/></button>
      {(selected !== today || anchor !== today) && <button className="reset-day" onClick={()=>{pick(null);setAnchor(today)}}>Aujourd’hui</button>}
    </nav>
  </div>;
}

export default function Dashboard() {
  const { user } = useAuth();
  const client = useQueryClient();
  const [savingTaskId, setSavingTaskId] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ["overview", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const since = new Date();
      since.setDate(since.getDate() - 6);
      since.setHours(0, 0, 0, 0);
      const [tasks, habits, focus] = await Promise.all([
        readAllPages((from, to) =>
          supabase
            .from("tasks")
            .select("id,title,priority,due_date,completed")
            .eq("user_id", user!.id)
            .order("id")
            .range(from, to),
        ),
        supabase
          .from("habits")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user!.id)
          .eq("is_archived", false),
        supabase
          .from("focus_sessions")
          .select("duration,created_at")
          .eq("user_id", user!.id)
          .gte("created_at", since.toISOString()),
      ]);
      for (const result of [habits, focus])
        if (result.error) throw new Error(result.error.message);
      const dates = Array.from({ length: 7 }, (_, index) => {
        const date = new Date();
        date.setDate(date.getDate() - 6 + index);
        return parisDateKey(date);
      });
      const week = dates.map((date) =>
        Math.round(
          (focus.data || [])
            .filter(
              (session) => parisDateKey(new Date(session.created_at)) === date,
            )
            .reduce((sum, session) => sum + session.duration, 0),
        ),
      );
      return {
        tasks,
        habitCount: habits.count || 0,
        week,
        focusMinutes: week.reduce((a, b) => a + b, 0),
      };
    },
  });
  if (query.isLoading)
    return (
      <div
        role="status"
        className="py-20 text-center text-sm text-muted-foreground"
      >
        Chargement de votre journée…
      </div>
    );
  if (query.isError)
    return (
      <div className="space-y-6">
        <div role="alert" className="panel p-8">
          <h1 className="text-lg font-semibold">
            Votre espace n’a pas pu être chargé.
          </h1>
          <p className="my-3 text-sm text-muted-foreground">
            Vérifiez votre connexion et la configuration de la base de données.
          </p>
          <Button onClick={() => void query.refetch()}>Réessayer</Button>
        </div>
      </div>
    );
  const toggle = async (task: OverviewTask) => {
    if (savingTaskId || !user) return;
    setSavingTaskId(task.id);
    try {
      const { error } = await supabase
        .from("tasks")
        .update({ completed: true, updated_at: new Date().toISOString() })
        .eq("id", task.id)
        .eq("user_id", user.id)
        .select("id")
        .single();
      if (error) throw error;
      await Promise.all([
        client.invalidateQueries({ queryKey: ["tasks", user.id] }),
        client.invalidateQueries({ queryKey: ["overview", user.id] }),
      ]);
      toast.success("Tâche terminée.");
    } catch {
      toast.error("La tâche n’a pas pu être mise à jour.");
    } finally {
      setSavingTaskId(null);
    }
  };
  return (
    <DashboardView
      data={query.data || emptyOverview}
      name={String(
        user?.user_metadata?.display_name ||
          user?.email?.split("@")[0] ||
          "vous",
      )}
      userId={user?.id}
      onToggle={toggle}
      savingTaskId={savingTaskId}
    />
  );
}
