import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { readAllPages } from "@/lib/pagination";
import { formatStudentDate } from "@/lib/student";
import { Button } from "@/components/ui/button";

const weekdays = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

function ArchiveSection({ title, rows }: {
  title: string;
  rows: { id: string; name: string; details: (string | null | undefined)[] }[];
}) {
  return (
    <details className="panel p-5" open={rows.length <= 10}>
      <summary className="cursor-pointer font-semibold">{title} · {rows.length}</summary>
      <ul className="mt-3 divide-y">
        {rows.map(({ id, name, details }) => (
          <li key={id} className="break-words py-3">
            <p className="text-sm font-medium">{name}</p>
            <p className="text-xs text-muted-foreground">{details.filter(Boolean).join(" · ")}</p>
          </li>
        ))}
        {rows.length === 0 && <li className="text-sm text-muted-foreground">Aucune donnée enregistrée.</li>}
      </ul>
    </details>
  );
}

export default function StudentHistory() {
  const { user } = useAuth();
  const userId = user?.id;
  const query = useQuery({
    queryKey: ["student-history", userId],
    enabled: Boolean(userId),
    queryFn: async ({ signal }) => {
      if (!userId) throw new Error("Connexion requise.");
      const [subjects, assignments, milestones, exams, schedules, grades, but] = await Promise.all([
        readAllPages((from, to) => supabase.from("subjects").select("id,name,teacher,room").eq("user_id", userId).order("id").range(from, to).abortSignal(signal)),
        readAllPages((from, to) => supabase.from("assignments").select("id,title,due_date,subject_id,status").eq("user_id", userId).order("due_date").order("id").range(from, to).abortSignal(signal)),
        readAllPages((from, to) => supabase.from("assignment_milestones").select("id,assignment_id,title,completed").eq("user_id", userId).order("sort_order").order("id").range(from, to).abortSignal(signal)),
        readAllPages((from, to) => supabase.from("exams").select("id,title,exam_date,subject_id,chapters").eq("user_id", userId).order("exam_date").order("id").range(from, to).abortSignal(signal)),
        readAllPages((from, to) => supabase.from("class_schedule").select("id,subject_id,day_of_week,start_time,end_time,room").eq("user_id", userId).order("day_of_week").order("start_time").order("id").range(from, to).abortSignal(signal)),
        readAllPages((from, to) => supabase.from("grades").select("id,title,subject_id,value,out_of,graded_at").eq("user_id", userId).order("graded_at", { ascending: false }).order("id").range(from, to).abortSignal(signal)),
        readAllPages((from, to) => supabase.from("but_grades").select("id,module_code,program_id,semester,value").eq("user_id", userId).order("semester").order("module_code").order("id").range(from, to).abortSignal(signal)),
      ]);
      return { subjects, assignments, milestones, exams, schedules, grades, but };
    },
  });
  const data = query.data;
  const subjects = new Map(data?.subjects.map((s) => [s.id, s.name]));
  const assignments = new Map(data?.assignments.map((a) => [a.id, a.title]));
  const subject = (id: string | null) => id ? subjects.get(id) : null;
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <header className="page-intro space-y-3">
        <h1 className="page-title">Archives étudiantes</h1>
        <p className="text-sm text-muted-foreground">Retrouvez les données saisies dans l’ancien espace Études.</p>
        <Button asChild variant="outline"><Link to="/student">Retour à l’espace étudiant</Link></Button>
      </header>
      {query.isPending && <p role="status">Chargement des archives…</p>}
      {query.isError && <div role="alert" className="panel space-y-3 p-5">
        <p>Impossible de lire les archives étudiantes.</p>
        <Button variant="outline" onClick={() => void query.refetch()}>Réessayer</Button>
      </div>}
      {data && (
        <>
          <ArchiveSection title="Matières" rows={data.subjects.map((s) => ({ id: s.id, name: s.name, details: [s.teacher, s.room] }))} />
          <ArchiveSection title="Devoirs et projets" rows={data.assignments.map((a) => ({ id: a.id, name: a.title, details: [subject(a.subject_id), a.due_date && formatStudentDate(a.due_date, true)] }))} />
          <ArchiveSection title="Étapes des devoirs" rows={data.milestones.map((a) => ({ id: a.id, name: a.title, details: [assignments.get(a.assignment_id), a.completed ? "Terminée" : "À faire"] }))} />
          <ArchiveSection title="Examens" rows={data.exams.map((e) => ({ id: e.id, name: e.title, details: [subject(e.subject_id), formatStudentDate(e.exam_date), e.chapters] }))} />
          <ArchiveSection title="Créneaux hebdomadaires" rows={data.schedules.map((s) => ({ id: s.id, name: subject(s.subject_id) ?? "Cours", details: [weekdays[s.day_of_week], `${s.start_time.slice(0, 5)}–${s.end_time.slice(0, 5)}`, s.room] }))} />
          <ArchiveSection title="Notes" rows={data.grades.map((g) => ({ id: g.id, name: g.title ?? subject(g.subject_id) ?? "Évaluation", details: [`${g.value} / ${g.out_of}`, formatStudentDate(g.graded_at, true)] }))} />
          <ArchiveSection title="Notes de BUT" rows={data.but.map((g) => ({ id: g.id, name: g.module_code, details: [g.program_id, `Semestre ${g.semester}`, `${g.value} / 20`] }))} />
        </>
      )}
    </div>
  );
}
