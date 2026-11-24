import { useState, useEffect, useRef, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUp, Sparkles, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getAIUsage } from "@/utils/aiLimits";
import { useAuth } from "@/hooks/useAuth";
import { useOnline } from "@/hooks/useOnline";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Markdown } from "@/components/Markdown";
import {
  assistantHistory,
  readSavedConversation,
  type AssistantMessage,
} from "@/lib/assistant-conversation";
import { aiConversationKey } from "@/lib/workspace-storage";

const starters = [
  "Aide-moi à décomposer un projet en petites étapes.",
  "Comment organiser mes révisions cette semaine ?",
  "Comment avancer quand je manque de motivation ?",
];
const briefingPrompts = {
  daily: "Aide-moi à préparer ma journée. Propose trois priorités et un premier créneau réaliste. Si je n’ai pas partagé mes tâches ou mes échéances, demande-moi les informations nécessaires.",
  monthly: "Préparons un bilan des 30 derniers jours. Distingue les faits datés fournis de mes impressions et propose un seul ajustement pour le mois prochain. Pose des questions si les données sont incomplètes.",
  habits: "Aide-moi à repérer les liens possibles entre mes habitudes, mes tâches et ma concentration. Ne suppose aucune causalité à partir de données incomplètes et propose une expérience simple.",
  study: "Aide-moi à bâtir un plan de révision. Commence par me demander les matières, les échéances et le temps dont je dispose.",
};
export default function AIAssistant() {
  const { user } = useAuth();
  return user ? <AssistantWorkspace key={user.id} userId={user.id} /> : null;
}

function AssistantWorkspace({ userId }: { userId: string }) {
  const [params] = useSearchParams();
  const online = useOnline();
  const key = aiConversationKey(userId);
  const [hasSnapshot, setHasSnapshot] = useState(() => {
    try {
      return Boolean(readSavedConversation(localStorage.getItem(key), userId));
    } catch {
      return false;
    }
  });
  const [storageFeedback, setStorageFeedback] = useState("");
  const [messages, setMessages] = useState<AssistantMessage[]>([]),
    [input, setInput] = useState(() => {
      const briefing = params.get("briefing");
      return briefing && Object.prototype.hasOwnProperty.call(briefingPrompts, briefing)
        ? briefingPrompts[briefing as keyof typeof briefingPrompts]
        : "";
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [includeJournal, setIncludeJournal] = useState(false),
    [includeHistory, setIncludeHistory] = useState(false),
    [personalize, setPersonalize] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const locked = useRef(false);
  const client = useQueryClient();
  const usage = useQuery({
    queryKey: ["ai-usage", userId],
    queryFn: async () => {
      const data = await getAIUsage();
      if (!data) throw new Error("Quota indisponible.");
      return data;
    },
  });
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length, busy]);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key !== key && event.key !== null) return;
      try {
        if (event.storageArea === localStorage)
          setHasSnapshot(Boolean(readSavedConversation(localStorage.getItem(key), userId)));
      } catch {
        setHasSnapshot(false);
      }
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key, userId]);

  const resetSharing = () => {
    setPersonalize(false);
    setIncludeJournal(false);
    setIncludeHistory(false);
  };
  const saveConversation = () => {
    if (!messages.length || locked.current) return;
    try {
      localStorage.setItem(key, JSON.stringify({ version: 1, userId, messages }));
      setHasSnapshot(true);
      setStorageFeedback("Conversation enregistrée dans ce navigateur.");
    } catch {
      setStorageFeedback("Ce navigateur n’a pas pu enregistrer la conversation.");
    }
  };
  const restoreConversation = () => {
    try {
      const saved = readSavedConversation(localStorage.getItem(key), userId);
      if (!saved) {
        setHasSnapshot(false);
        setStorageFeedback("Aucune conversation enregistrée dans ce navigateur.");
        return;
      }
      setMessages(saved);
      setError("");
      resetSharing();
      setStorageFeedback("Conversation restaurée.");
    } catch {
      setStorageFeedback("Ce navigateur n’a pas pu lire la conversation enregistrée.");
    }
  };
  const deleteSnapshot = () => {
    try {
      localStorage.removeItem(key);
      setHasSnapshot(false);
      setStorageFeedback("Copie supprimée de ce navigateur.");
    } catch {
      setStorageFeedback("Ce navigateur n’a pas pu supprimer la copie.");
    }
  };
  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!online || !input.trim() || locked.current || !usage.data?.remaining) return;
    locked.current = true;
    setBusy(true);
    setError("");
    const text = input.trim();
    const history = assistantHistory(messages, { includeHistory, personalize, includeJournal });
    const userMessageId = crypto.randomUUID();
    const usedData = { usedProductivityData: personalize, usedJournal: includeJournal };
    setMessages((current) => [
      ...current,
      { id: userMessageId, role: "user", content: text, ...usedData },
    ]);
    setInput("");
    try {
      const { data, error: problem } = await supabase.functions.invoke(
        personalize ? "gemini-chat-enhanced" : "gemini-chat",
        {
          body: {
            message: text,
            context: {
              ...(history.length ? { recent_messages: history } : {}),
              analysis_mode: personalize,
              include_journal: includeJournal,
            },
          },
        },
      );
      if (problem) {
        let code: string | undefined;
        if (problem.context instanceof Response) {
          try {
            code = (await problem.context.json()).code;
          } catch {
            /* generic error below */
          }
        }
        throw new Error(
          code === "AI_CREDITS_EXHAUSTED"
            ? "Votre quota est épuisé. Consultez vos crédits pour connaître le prochain renouvellement."
            : "L’assistant est indisponible. Vérifiez votre connexion ou réessayez plus tard.",
        );
      }
      if (!data || typeof data.response !== "string" || !data.response.trim())
        throw new Error("La réponse reçue est vide. Réessayez.");
      setMessages((current) => [
        ...current,
        { id: crypto.randomUUID(), role: "assistant", content: data.response, ...usedData },
      ]);
    } catch (problem) {
      setError(
        problem instanceof Error ? problem.message : "La demande a échoué.",
      );
      setMessages((current) => current.filter(({ id }) => id !== userMessageId));
      setInput(text);
    } finally {
      locked.current = false;
      setBusy(false);
      await client.invalidateQueries({ queryKey: ["ai-usage", userId] });
    }
  };
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="page-intro flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow mb-3">PENSEZ À VOIX HAUTE</p>
          <h1 className="page-title">
            Votre assistant<span className="text-primary">.</span>
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Des idées concrètes pour trouver votre prochain pas.
          </p>
        </div>
        <Link
          to="/credits"
          className="rounded-lg border bg-card px-3 py-2 text-xs text-muted-foreground"
        >
          {usage.isError
            ? "Quota indisponible"
            : usage.isLoading
              ? "Vérification des crédits…"
              : `${usage.data?.remaining} crédits disponibles`}
        </Link>
      </div>
      <section className="assistant-surface panel flex min-h-[480px] flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-4">
          <span className="flex items-center gap-2 text-xs font-medium">
            <Sparkles size={15} className="text-primary" />
            Deepflow IA
          </span>
          <Button
            variant="ghost"
            size="sm"
            disabled={(!messages.length && !input) || busy}
            onClick={() => {
              setMessages([]);
              setInput("");
              setError("");
              resetSharing();
            }}
            className="gap-2 text-xs"
          >
            <Trash2 size={13} />
            Effacer la discussion
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-1 border-b px-4 py-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={!messages.length || busy}
            onClick={saveConversation}
          >
            {hasSnapshot ? "Remplacer la copie locale" : "Enregistrer dans ce navigateur"}
          </Button>
          {hasSnapshot && (
            <>
              <Button variant="ghost" size="sm" disabled={busy || messages.length > 0} onClick={restoreConversation}>
                Restaurer la copie
              </Button>
              <Button variant="ghost" size="sm" disabled={busy} onClick={deleteSnapshot}>
                Supprimer la copie
              </Button>
            </>
          )}
          {storageFeedback && (
            <p role="status" className="w-full px-3 text-xs text-muted-foreground">
              {storageFeedback}
            </p>
          )}
        </div>
        <div
          className="max-h-[55dvh] flex-1 space-y-5 overflow-y-auto p-5 md:p-8"
          role="log"
          aria-label="Conversation avec l’assistant"
          aria-live="polite"
        >
          {messages.length === 0 ? (
            <div className="py-5">
              <div className="mb-5 grid h-11 w-11 place-items-center rounded-2xl bg-primary/10 text-primary">
                <Sparkles size={22} strokeWidth={1.5} />
              </div>
              <h2 className="text-xl font-semibold tracking-tight">
                Par où voulez-vous commencer ?
              </h2>
              <p className="mb-7 mt-2 text-sm text-muted-foreground">
                Un projet flou, une semaine chargée ou simplement besoin de
                recul.
              </p>
              <div className="flex flex-col gap-2">
                {starters.map((text) => (
                  <button
                    key={text}
                    onClick={() => setInput(text)}
                    className="rounded-xl border px-4 py-3 text-left text-xs text-muted-foreground hover:border-primary/30 hover:text-foreground"
                  >
                    {text}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message) => (
              <article
                key={message.id}
                className={
                  message.role === "user"
                    ? "ml-auto max-w-[90%] rounded-2xl bg-primary/10 px-5 py-4 text-sm"
                    : "mr-auto max-w-full py-2 text-sm"
                }
              >
                <span className="sr-only">
                  {message.role === "user" ? "Vous : " : "Assistant : "}
                </span>
                {message.role === "assistant" ? (
                  <Markdown content={message.content} />
                ) : (
                  <p className="whitespace-pre-wrap break-words">
                    {message.content}
                  </p>
                )}
              </article>
            ))
          )}
          {busy && (
            <p role="status" className="text-sm text-muted-foreground">
              L’assistant prépare sa réponse…
            </p>
          )}
          <div ref={endRef} />
        </div>
        <div className="border-t px-5 py-4">
          <div className="mb-4 flex flex-col gap-2">
            <Label className="flex items-start gap-2 text-xs font-normal leading-relaxed">
              <input
                type="checkbox"
                checked={includeHistory}
                disabled={busy}
                onChange={(event) => setIncludeHistory(event.target.checked)}
                className="mt-0.5"
              />
              Envoyer aussi les messages précédents au fournisseur IA.
            </Label>
            <Label className="flex items-start gap-2 text-xs font-normal leading-relaxed">
              <input
                type="checkbox"
                checked={personalize}
                disabled={busy}
                onChange={(event) => {
                  setPersonalize(event.target.checked);
                  if (!event.target.checked) setIncludeJournal(false);
                }}
                className="mt-0.5"
              />
              Inclure mes tâches, habitudes, objectifs et sessions pour
              personnaliser la réponse.
            </Label>
            <Label className="flex items-start gap-2 text-xs font-normal leading-relaxed">
              <input
                type="checkbox"
                checked={includeJournal}
                disabled={busy || !personalize}
                onChange={(event) => setIncludeJournal(event.target.checked)}
                className="mt-0.5"
              />
              Envoyer aussi mon journal et mes réflexions au fournisseur IA.
            </Label>
          </div>
          {error && (
            <p role="alert" className="mb-3 text-sm text-destructive">
              {error}
            </p>
          )}
          {usage.isError && (
            <p role="alert" className="mb-3 text-sm text-destructive">
              Le quota ne peut pas être vérifié.{" "}
              <button
                onClick={() => void usage.refetch()}
                className="underline"
              >
                Actualiser
              </button>
            </p>
          )}
          <form onSubmit={send} className="assistant-compose relative">
            <Textarea
              name="message"
              aria-label="Votre message à l’assistant"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              maxLength={4000}
              rows={2}
              placeholder="Une idée, une question, un projet…"
              className="resize-none pr-14"
              disabled={busy}
            />
            <Button
              type="submit"
              size="icon"
              aria-label="Envoyer le message"
              onPointerDown={(event) => event.preventDefault()}
              disabled={!online || busy || !input.trim() || !usage.data?.remaining}
              className="absolute bottom-2 right-2 rounded-lg"
            >
              <ArrowUp size={18} />
            </Button>
          </form>
        </div>
      </section>
      <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
        1 crédit par réponse réussie. Vérifiez les conseils de l’IA. La copie
        locale est facultative et supprimée à la déconnexion.
      </p>
    </div>
  );
}
