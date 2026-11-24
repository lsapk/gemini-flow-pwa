import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { focusSessionKey } from "@/lib/workspace-storage";
import {
  finishFocus,
  pauseFocus,
  readFocusSession,
  remainingFocusSeconds,
  resumeFocus,
  type FocusSessionState,
} from "@/lib/focus-session";

const storageMessage =
  "Le navigateur ne permet pas de mémoriser le minuteur. Gardez cet onglet ouvert.";

type FocusController = {
  session: FocusSessionState | null;
  seconds: number;
  busy: boolean;
  saveError: string;
  storageError: string;
  start: (title: string, duration: number) => void;
  togglePause: () => void;
  complete: () => void;
};

const FocusContext = createContext<FocusController | null>(null);

export function useFocusController() {
  return useContext(FocusContext);
}

export function FocusProvider({
  userId,
  children,
}: {
  userId: string;
  children: ReactNode;
}) {
  const key = focusSessionKey(userId);
  const [session, setSession] = useState(() => {
    try {
      return readFocusSession(localStorage.getItem(key), userId);
    } catch {
      return null;
    }
  });
  const current = useRef(session);
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [storageError, setStorageError] = useState("");
  const pending = useRef(false);
  const attempted = useRef<string | null>(null);
  const inMemoryOnly = useRef(false);
  const mounted = useRef(false);
  const client = useQueryClient();

  const accept = useCallback((next: FocusSessionState | null) => {
    if (next?.id !== current.current?.id) {
      attempted.current = null;
      setSaveError("");
    }
    current.current = next;
    setSession(next);
    setNow(Date.now());
  }, []);

  const latest = useCallback(() => {
    if (!inMemoryOnly.current) {
      try {
        return readFocusSession(localStorage.getItem(key), userId);
      } catch {
        setStorageError(storageMessage);
      }
    }
    return current.current;
  }, [key, userId]);

  const persist = useCallback(
    (next: FocusSessionState | null) => {
      try {
        if (next) localStorage.setItem(key, JSON.stringify(next));
        else localStorage.removeItem(key);
        inMemoryOnly.current = false;
        setStorageError("");
      } catch {
        inMemoryOnly.current = true;
        setStorageError(storageMessage);
      }
      accept(next);
    },
    [accept, key],
  );

  const perform = useCallback(
    async (action: (stored: FocusSessionState | null) => Promise<void> | void) => {
      if (pending.current) return;
      pending.current = true;
      setBusy(true);
      const run = async () => {
        if (!mounted.current) return;
        const stored = latest();
        accept(stored);
        await action(stored);
      };
      try {
        // Serialize tab mutations and completion when Web Locks is available.
        if (navigator.locks) await navigator.locks.request(key, run);
        else await run();
      } finally {
        pending.current = false;
        if (mounted.current) setBusy(false);
      }
    },
    [accept, key, latest],
  );

  const complete = useCallback(
    (sessionId: string) => {
      void perform(async (stored) => {
        if (stored?.id !== sessionId) return;
        attempted.current = sessionId;
        setSaveError("");
        const finished = finishFocus(stored);
        if (finished !== stored) persist(finished);
        const duration = Math.floor(
          (finished.totalSeconds - finished.remainingSeconds) / 60,
        );
        try {
          if (duration > 0) {
            if (!navigator.onLine) throw new Error("Hors ligne");
            const result = await supabase.from("focus_sessions").upsert(
              {
                id: finished.id,
                user_id: userId,
                title: finished.title,
                duration,
                started_at: new Date(finished.startedAt).toISOString(),
                completed_at: new Date(finished.finishedAt!).toISOString(),
              },
              { onConflict: "id", ignoreDuplicates: true },
            );
            if (result.error) throw result.error;
          }
        } catch {
          if (mounted.current && latest()?.id === sessionId)
            setSaveError("Enregistrement en attente. Réessayez lorsque la connexion revient.");
          return;
        }
        if (!mounted.current) return;
        const storedAfterSave = latest();
        if (storedAfterSave?.id === sessionId) persist(null);
        else accept(storedAfterSave);
        if (duration > 0) {
          void client.invalidateQueries({ queryKey: ["focus-stats", userId] });
          void client.invalidateQueries({ queryKey: ["focus-history", userId] });
          void client.invalidateQueries({ queryKey: ["overview", userId] });
          void client.invalidateQueries({ queryKey: ["analytics", userId] });
          toast.success("Session enregistrée. Prenez un moment pour souffler.");
        } else {
          toast("Session arrêtée avant une minute. Aucune statistique ajoutée.");
        }
      }).catch(() => {
        if (mounted.current) setSaveError("Réessayez l’enregistrement de la session.");
      });
    },
    [accept, client, latest, perform, persist, userId],
  );

  useEffect(() => {
    mounted.current = true;
    const sync = () => accept(latest());
    const onStorage = (event: StorageEvent) => {
      if (event.key === key || event.key === null) sync();
    };
    const onOnline = () => {
      sync();
      const stored = current.current;
      if (stored && (remainingFocusSeconds(stored) === 0 || stored.finishedAt !== undefined))
        complete(stored.id);
    };
    sync();
    window.addEventListener("focus", sync);
    window.addEventListener("online", onOnline);
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", sync);
    return () => {
      mounted.current = false;
      window.removeEventListener("focus", sync);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [accept, complete, key, latest]);

  const deadline = session?.deadline;
  useEffect(() => {
    if (deadline == null) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [deadline]);

  const seconds = session ? remainingFocusSeconds(session, now) : 0;
  useEffect(() => {
    if (
      session &&
      (seconds === 0 || session.finishedAt !== undefined) &&
      attempted.current !== session.id &&
      !busy
    ) {
      complete(session.id);
    }
  }, [busy, complete, seconds, session]);

  const start = (title: string, duration: number) => {
    void perform((stored) => {
      if (stored) return;
      const startedAt = Date.now();
      persist({
        id: crypto.randomUUID(),
        userId,
        title,
        totalSeconds: duration * 60,
        remainingSeconds: duration * 60,
        deadline: startedAt + duration * 60_000,
        startedAt,
      });
    }).catch(() => {
      if (mounted.current) setStorageError("Le minuteur n’a pas pu démarrer. Réessayez.");
    });
  };

  const togglePause = () => {
    void perform((stored) => {
      if (
        !stored ||
        stored.id !== session?.id ||
        stored.finishedAt !== undefined ||
        remainingFocusSeconds(stored) === 0
      )
        return;
      persist(stored.deadline === null ? resumeFocus(stored) : pauseFocus(stored));
    }).catch(() => {
      if (mounted.current) setStorageError("Le minuteur n’a pas pu être modifié. Réessayez.");
    });
  };

  return (
    <FocusContext.Provider
      value={{
        session,
        seconds,
        busy,
        saveError,
        storageError,
        start,
        togglePause,
        complete: () => {
          if (session) complete(session.id);
        },
      }}
    >
      {children}
    </FocusContext.Provider>
  );
}
