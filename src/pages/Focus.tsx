import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Play, Pause, Check, Timer } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFocusController } from "@/components/layout/FocusController";
import { shiftDateKey } from "@/lib/habit-progress";
import { readAllPages } from "@/lib/pagination";
import { parisWallTime } from "@/lib/student";
import { parisDateKey } from "@/lib/task-planning";

export default function Focus() {
  const { user } = useAuth();
  const controller = useFocusController();
  const [duration, setDuration] = useState(25);
  const today = parisDateKey(new Date());
  const stats = useQuery({
    queryKey: ["focus-stats", user?.id, today],
    enabled: Boolean(user),
    queryFn: async ({ signal }) => {
      const since = parisWallTime(`${shiftDateKey(today, -6)}T00:00`);
      const until = parisWallTime(`${shiftDateKey(today, 1)}T00:00`);
      const sessions = await readAllPages((from, to) => supabase
        .from("focus_sessions")
        .select("duration")
        .eq("user_id", user!.id)
        .gte("completed_at", since)
        .lt("completed_at", until)
        .order("id")
        .range(from, to)
        .abortSignal(signal),
      );
      return {
        count: sessions.length,
        minutes: Math.round(sessions.reduce((sum, item) => sum + Math.max(0, item.duration || 0), 0)),
      };
    },
  });
  if (!controller) return null;
  const { session, busy, saveError, storageError, togglePause, complete, start } =
    controller;
  const seconds = session ? controller.seconds : duration * 60;
  const finished = session?.finishedAt !== undefined || Boolean(session && seconds === 0);
  const submitSession = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = String(new FormData(event.currentTarget).get("title") || "").trim();
    if (title) start(title, duration);
  };
  return (
    <div className="mx-auto max-w-3xl space-y-7">
      <div className="page-intro">
        <p className="eyebrow mb-3">UNE CHOSE À LA FOIS</p>
        <h1 className="page-title">
          Entrez dans le flow<span className="text-primary">.</span>
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Un moment de calme pour avancer sur ce qui compte.
        </p>
      </div>
      <section className="focus-room panel overflow-hidden">
        <div className="flex items-center gap-2 border-b px-6 py-4 text-xs text-muted-foreground">
          <span
            className={`h-1.5 w-1.5 rounded-full ${session?.deadline ? "bg-emerald-500" : "bg-primary/50"}`}
          />
          {session
            ? finished
              ? "En attente d’enregistrement"
              : session.deadline
                ? "Concentration en cours"
                : "En pause"
            : "Votre prochaine session"}
        </div>
        <div className="p-6 text-center md:p-12">
          <Timer
            className="mx-auto mb-5 text-primary/70"
            size={25}
            strokeWidth={1.3}
          />
          {session && (
            <h2 className="mx-auto max-w-sm break-words text-sm font-medium">
              {session.title}
            </h2>
          )}
          <div
            role="timer"
            aria-label={`${Math.floor(seconds / 60)} minutes et ${seconds % 60} secondes`}
            className="focus-clock my-8 font-light leading-none tabular-nums"
          >
            {String(Math.floor(seconds / 60)).padStart(2, "0")}
            <span className="text-muted-foreground/40">:</span>
            {String(seconds % 60).padStart(2, "0")}
          </div>
          {session ? (
            <div className="flex flex-wrap justify-center gap-3">
              {!finished && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={togglePause}
                  className="gap-2"
                >
                  {session.deadline ? (
                    <>
                      <Pause size={16} />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play size={16} />
                      Reprendre
                    </>
                  )}
                </Button>
              )}
              <Button
                disabled={busy}
                onClick={complete}
                className="gap-2"
              >
                <Check size={16} />
                {busy
                  ? "Enregistrement…"
                  : finished
                    ? "Réessayer l’enregistrement"
                    : "Terminer et enregistrer"}
              </Button>
            </div>
          ) : (
            <form
              onSubmit={submitSession}
              className="mx-auto max-w-sm space-y-5 text-left"
            >
              <div className="space-y-2">
                <Label htmlFor="focus-title">
                  Sur quoi allez-vous avancer ?
                </Label>
                <Input
                  id="focus-title"
                  name="title"
                  placeholder="Relire mon cours de statistiques…"
                  maxLength={200}
                  required
                />
              </div>
              <div
                className="flex flex-wrap gap-2"
                role="group"
                aria-label="Durée de la session"
              >
                {[15, 25, 45, 60, 90].map((value) => (
                  <Button
                    type="button"
                    size="sm"
                    key={value}
                    variant={duration === value ? "secondary" : "ghost"}
                    aria-pressed={duration === value}
                    onClick={() => setDuration(value)}
                  >
                    {value} min
                  </Button>
                ))}
              </div>
              <Button type="submit" disabled={busy} className="w-full gap-2">
                <Play size={16} />
                Commencer ma session
              </Button>
            </form>
          )}
          {(saveError || storageError) && (
            <p
              role="alert"
              className="mx-auto mt-6 max-w-sm text-sm text-destructive"
            >
              {[saveError, storageError].filter(Boolean).join(" ")}
            </p>
          )}
          <p className="mt-8 text-xs text-muted-foreground">
            Le minuteur se recale après la veille. Aucune notification en
            arrière-plan n’est garantie.
          </p>
        </div>
      </section>
      <div className="grid grid-cols-2 gap-4">
        <div className="panel p-5">
          <p className="text-xs text-muted-foreground">Sessions sur 7 jours</p>
          <p className="mt-3 text-2xl font-semibold">
            {stats.isError ? "—" : (stats.data?.count ?? "…")}
          </p>
        </div>
        <div className="panel p-5">
          <p className="text-xs text-muted-foreground">
            Minutes de concentration
          </p>
          <p className="mt-3 text-2xl font-semibold">
            {stats.isError ? "—" : (stats.data?.minutes ?? "…")}
          </p>
        </div>
      </div>
      {stats.isError && (
        <p role="alert" className="text-sm text-destructive">
          Les statistiques n’ont pas pu être chargées.
        </p>
      )}
    </div>
  );
}
