import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { useOnline } from "@/hooks/useOnline";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import JournalEntryCard from "@/components/JournalEntryCard";
import {
  Plus,
  BookOpen,
  X,
  Sparkles,
  RefreshCw,
  Send,
  Check,
  Pencil,
  Trash2,
  History,
} from "lucide-react";
import { JournalEntry } from "@/types";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { Badge } from "@/components/ui/badge";
import { motion, AnimatePresence } from "framer-motion";
import { Skeleton } from "@/components/ui/skeleton";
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
import { cn } from "@/lib/utils";
import { readJournalDrafts, type JournalDraft, type JournalDrafts, type ReflectionDraft, type ReflectionEdit } from "@/lib/journal-draft";
import { journalDraftKey } from "@/lib/workspace-storage";

const moods = [
  {
    value: "excellent",
    label: "🌟 Excellent",
    color: "bg-green-500/10 text-green-700 dark:text-green-400",
  },
  {
    value: "tres-heureux",
    label: "😄 Très heureux",
    color: "bg-green-500/10 text-green-700 dark:text-green-400",
  },
  {
    value: "heureux",
    label: "😊 Heureux",
    color: "bg-blue-500/10 text-blue-700 dark:text-blue-400",
  },
  {
    value: "bien",
    label: "🙂 Bien",
    color: "bg-blue-500/10 text-blue-700 dark:text-blue-400",
  },
  {
    value: "motive",
    label: "💪 Motivé",
    color: "bg-purple-500/10 text-purple-700 dark:text-purple-400",
  },
  {
    value: "calme",
    label: "🧘 Calme",
    color: "bg-teal-500/10 text-teal-700 dark:text-teal-400",
  },
  {
    value: "confiant",
    label: "😎 Confiant",
    color: "bg-blue-500/10 text-blue-700 dark:text-blue-400",
  },
  {
    value: "inspire",
    label: "✨ Inspiré",
    color: "bg-purple-500/10 text-purple-700 dark:text-purple-400",
  },
  {
    value: "energique",
    label: "⚡ Énergique",
    color: "bg-orange-500/10 text-orange-700 dark:text-orange-400",
  },
  {
    value: "neutre",
    label: "😐 Neutre",
    color: "bg-secondary text-muted-foreground",
  },
  {
    value: "fatigue",
    label: "😴 Fatigué",
    color: "bg-secondary text-muted-foreground",
  },
  {
    value: "stresse",
    label: "😰 Stressé",
    color: "bg-orange-500/10 text-orange-700 dark:text-orange-400",
  },
  {
    value: "anxieux",
    label: "😟 Anxieux",
    color: "bg-orange-500/10 text-orange-700 dark:text-orange-400",
  },
  {
    value: "triste",
    label: "😢 Triste",
    color: "bg-red-500/10 text-red-700 dark:text-red-400",
  },
  {
    value: "frustre",
    label: "😤 Frustré",
    color: "bg-red-500/10 text-red-700 dark:text-red-400",
  },
  {
    value: "en-colere",
    label: "😡 En colère",
    color: "bg-red-500/10 text-red-700 dark:text-red-400",
  },
];

const REFLECTION_QUESTIONS = [
  "Quelle est votre plus grande source de motivation dans la vie ?",
  "Qu'est-ce qui vous rend le plus fier(e) de vous ?",
  "Quels sont vos trois plus grands rêves ou aspirations ?",
  "Comment décririez-vous votre personnalité en quelques mots ?",
  "Quelle est votre plus grande force selon vous ?",
  "Qu'est-ce qui vous fait vous sentir le plus épanoui(e) ?",
  "Comment gérez-vous le stress et les défis ?",
  "Qu'est-ce qui vous inspire le plus chez les autres ?",
  "Quel impact aimeriez-vous avoir sur le monde ?",
  "Quelles sont vos valeurs les plus importantes ?",
  "Comment définiriez-vous le succès pour vous ?",
  "Qu'est-ce qui vous pousse à sortir de votre zone de confort ?",
  "Quelle version de vous-même voulez-vous devenir dans 5 ans ?",
  "Quelle habitude transformerait le plus votre vie si vous la maîtrisiez ?",
  "Quel aspect de votre vie mérite plus d'attention aujourd'hui ?",
  "Qu'est-ce que vous repoussez depuis trop longtemps et pourquoi ?",
  "Quelle peur vous empêche d'avancer vers vos objectifs ?",
  "Quelle est la leçon la plus importante que vous avez apprise cette année ?",
  "Quelle compétence voulez-vous absolument maîtriser et pourquoi ?",
  "Qu'est-ce qui différencie vos bonnes journées de vos mauvaises journées ?",
  "Quelle limite personnelle devez-vous dépasser pour grandir ?",
  "Quel sacrifice êtes-vous prêt(e) à faire pour atteindre vos objectifs ?",
  "Quelle croyance limitante devez-vous abandonner ?",
  "Comment mesurez-vous votre progression personnelle ?",
  "Quelle action quotidienne a le plus d'impact sur votre bien-être ?",
  "Comment équilibrez-vous ambition et contentement ?",
  "Quelle promesse devez-vous vous faire à vous-même ?",
  "Comment transformez-vous les échecs en opportunités d'apprentissage ?",
  "Comment cultivez-vous la gratitude au quotidien ?",
  "Quel changement de mentalité pourrait débloquer votre potentiel ?",
  "Comment créez-vous des moments de flow dans votre journée ?",
  "Quelle habitude toxique devez-vous éliminer définitivement ?",
  "Comment optimisez-vous votre énergie tout au long de la journée ?",
  "Comment cultivez-vous la résilience face aux obstacles ?",
  "Qui êtes-vous vraiment quand personne ne vous regarde ?",
  "Quel événement de votre enfance a le plus façonné qui vous êtes aujourd'hui ?",
  "Quelle partie de vous-même avez-vous du mal à accepter ?",
  "Quelle émotion avez-vous le plus de mal à exprimer et pourquoi ?",
  "Comment votre peur de l'échec influence-t-elle vos choix de vie ?",
  "Comment vos choix d'aujourd'hui façonnent-ils votre futur ?",
  "Quelle question devriez-vous vous poser plus souvent pour rester aligné(e) ?",
];

function newReflection(): ReflectionDraft {
  return {
    id: crypto.randomUUID(),
    question: REFLECTION_QUESTIONS[Math.floor(Math.random() * REFLECTION_QUESTIONS.length)],
    answer: "",
  };
}

export default function Journal() {
  const { user } = useAuth();
  return user ? <JournalWorkspace key={user.id} userId={user.id} /> : null;
}

function JournalWorkspace({ userId }: { userId: string }) {
  const online = useOnline();
  const client = useQueryClient();
  const draftKey = journalDraftKey(userId);
  const [restored] = useState(() => {
    try {
      return readJournalDrafts(sessionStorage.getItem(draftKey), userId);
    } catch {
      return null;
    }
  });
  const [params, setParams] = useSearchParams();
  const [rememberedTab, setRememberedTab] = useState<JournalDrafts["activeTab"]>(restored?.activeTab ?? "journal");
  const requestedTab = params.get("tab");
  const activeTab = requestedTab === "journal" || requestedTab === "reflection" ? requestedTab : rememberedTab;
  function setActiveTab(tab: JournalDrafts["activeTab"]) {
    setRememberedTab(tab);
    if (params.has("tab")) {
      const next = new URLSearchParams(params);
      next.set("tab", tab);
      setParams(next, { replace: true });
    }
  }
  const [draft, setDraft] = useState<JournalDraft | null>(restored?.entry ?? null);
  const [reflection, setReflection] = useState(restored?.reflection ?? newReflection);
  const [canStoreDraft, setCanStoreDraft] = useState(true);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const [reflectionEdit, setReflectionEdit] = useState<ReflectionEdit | null>(restored?.reflectionEdit ?? null);
  const [deleteReflectionId, setDeleteReflectionId] = useState<string | null>(
    null,
  );

  const queryKey = ["journal-workspace", userId];
  const history = useQuery({
    queryKey,
    enabled: online,
    queryFn: async ({ signal }) => {
      const [journalRes, reflectionRes] = await Promise.all([
        supabase
          .from("journal_entries")
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .abortSignal(signal),
        supabase
          .from("daily_reflections")
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .abortSignal(signal),
      ]);

      if (journalRes.error) throw journalRes.error;
      if (reflectionRes.error) throw reflectionRes.error;

      return {
        entries: (journalRes.data || []).map((entry) => ({
          ...entry,
          tags: Array.isArray(entry.tags)
            ? entry.tags
            : entry.tags
              ? [entry.tags]
              : [],
          updated_at: entry.updated_at || entry.created_at,
        })),
        reflections: reflectionRes.data || [],
      };
    },
  });
  const entries = history.data?.entries ?? [];
  const reflections = history.data?.reflections ?? [];
  const visibleReflections = reflectionEdit && !reflections.some(({ id }) => id === reflectionEdit.id)
    ? [reflectionEdit, ...reflections]
    : reflections;
  const haveDraft = Boolean(draft || reflection.answer || reflectionEdit);

  useLayoutEffect(() => {
    try {
      if (haveDraft) {
        const snapshot = { version: 1, userId, activeTab, entry: draft, reflection, reflectionEdit };
        sessionStorage.setItem(draftKey, JSON.stringify(snapshot));
      } else {
        sessionStorage.removeItem(draftKey);
      }
      setCanStoreDraft(true);
    } catch {
      setCanStoreDraft(false);
    }
  }, [activeTab, draft, draftKey, haveDraft, reflection, reflectionEdit, userId]);

  const save = async (write: () => Promise<void>, failure: string) => {
    if (!online || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await write();
      void client.invalidateQueries({ queryKey });
      void client.invalidateQueries({ queryKey: ["analytics", userId] });
    } catch {
      toast.error(failure);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const openJournalForm = () => setDraft({
    id: crypto.randomUUID(),
    editing: false,
    title: format(new Date(), "dd MMMM yyyy", { locale: fr }),
    content: "",
    mood: "",
  });
  const updateDraft = (values: Partial<JournalDraft>) => {
    setDraft((current) => current && { ...current, ...values });
  };
  const closeJournalForm = () => {
    if (!draft?.content.trim() || confirm("Abandonner ce brouillon ?")) setDraft(null);
  };
  const handleJournalSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft?.title.trim() || !draft.content.trim()) return;
    void save(async () => {
      const entryData = {
        title: draft.title.trim(),
        content: draft.content.trim(),
        mood: draft.mood || null,
      };
      const table = supabase.from("journal_entries");
      const write = draft.editing
        ? table
          .update(entryData)
          .eq("id", draft.id)
          .eq("user_id", userId)
        : table.upsert({ ...entryData, id: draft.id, user_id: userId });
      const { error } = await write.select("id").single();
      if (error) throw error;
      setDraft(null);
      toast.success(draft.editing ? "Entrée mise à jour !" : "Entrée créée !");
    }, "Impossible d’enregistrer cette entrée. Votre brouillon reste ouvert.");
  };
  const handleJournalEdit = (entry: JournalEntry) => {
    if (saving || draft?.id === entry.id) return;
    if (draft?.content.trim() && !confirm("Abandonner le brouillon ouvert ?")) return;
    setDraft({
      id: entry.id,
      editing: true,
      title: entry.title,
      content: entry.content,
      mood: entry.mood || "",
    });
  };
  const handleJournalDelete = (entryId: string) => {
    if (!online || saving || !confirm("Supprimer cette entrée ?")) return;
    void save(async () => {
      const { error } = await supabase
        .from("journal_entries")
        .delete()
        .eq("id", entryId)
        .eq("user_id", userId);
      if (error) throw error;
      setDraft((current) => current?.id === entryId ? null : current);
      toast.success("Entrée supprimée !");
    }, "Impossible de supprimer cette entrée.");
  };

  const generateNewQuestion = () => {
    if (!reflection.answer.trim() || confirm("Abandonner cette réponse ?")) {
      setReflection(newReflection());
    }
  };
  const saveReflection = () => {
    if (!reflection.answer.trim()) return;
    void save(async () => {
      const { error } = await supabase
        .from("daily_reflections")
        .upsert({ ...reflection, user_id: userId, answer: reflection.answer.trim() })
        .select("id")
        .single();
      if (error) throw error;
      toast.success("Réflexion sauvegardée !");
      setReflection(newReflection());
    }, "Impossible d’enregistrer cette réflexion. Votre brouillon reste ouvert.");
  };
  const startReflectionEdit = ({ id, question, answer, created_at }: ReflectionEdit) => {
    if (reflectionEdit && !confirm("Abandonner la modification ouverte ?")) return;
    setReflectionEdit({ id, question, answer, created_at });
  };
  const updateReflection = () => {
    if (!reflectionEdit?.answer.trim()) return;
    void save(async () => {
      const { error } = await supabase
        .from("daily_reflections")
        .update({ answer: reflectionEdit.answer.trim() })
        .eq("id", reflectionEdit.id)
        .eq("user_id", userId)
        .select("id")
        .single();
      if (error) throw error;
      toast.success("Réflexion modifiée !");
      setReflectionEdit(null);
    }, "Impossible de modifier cette réflexion.");
  };
  const deleteReflection = () => {
    if (!deleteReflectionId) return;
    void save(async () => {
      const { error } = await supabase
        .from("daily_reflections")
        .delete()
        .eq("id", deleteReflectionId)
        .eq("user_id", userId);
      if (error) throw error;
      toast.success("Réflexion supprimée");
      setDeleteReflectionId(null);
    }, "Impossible de supprimer cette réflexion.");
  };

  const getMoodInfo = (v: string) => moods.find((m) => m.value === v);

  return (
    <div className="container mx-auto p-4 sm:p-6 space-y-6 max-w-4xl min-h-[calc(100vh-100px)]">
      {/* Header */}
      <div className="page-intro flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center gap-3">
          <div className="h-12 w-12 rounded-[1.25rem] bg-primary/10 flex items-center justify-center text-primary shadow-inner">
            <BookOpen className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight">
              Journal & Réflexion
            </h1>
            <p className="text-sm text-muted-foreground font-medium">
              Capturez vos pensées et évoluez chaque jour
            </p>
          </div>
        </div>
        <div className="flex bg-secondary p-1 rounded-2xl border self-stretch sm:self-auto" role="group" aria-label="Mode du journal">
          <button
            type="button"
            aria-pressed={activeTab === "journal"}
            onClick={() => setActiveTab("journal")}
            className={cn(
              "flex-1 sm:flex-none px-4 py-2 rounded-xl text-sm font-semibold transition-colors duration-150",
              activeTab === "journal"
                ? "bg-background shadow-sm text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Journal
          </button>
          <button
            type="button"
            aria-pressed={activeTab === "reflection"}
            onClick={() => setActiveTab("reflection")}
            className={cn(
              "flex-1 sm:flex-none px-4 py-2 rounded-xl text-sm font-semibold transition-colors duration-150",
              activeTab === "reflection"
                ? "bg-background shadow-sm text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Réflexion
          </button>
        </div>
      </div>

      {(!online || haveDraft) && (
        <p role="status" className="text-sm text-muted-foreground">
          {!online && "La publication et le chargement de l’historique nécessitent une connexion. "}
          {haveDraft && (canStoreDraft
            ? "Votre brouillon est conservé dans cet onglet."
            : "Votre navigateur ne peut pas conserver ce brouillon en dehors de cette page.")}
        </p>
      )}
      {online && history.isError && (
        <p role="alert" className="text-sm text-destructive">
          Impossible de charger l’historique. <button type="button" className="underline" onClick={() => void history.refetch()}>Réessayer</button>
        </p>
      )}
      <AnimatePresence mode="wait">
        {activeTab === "journal" ? (
          <motion.div
            key="journal"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="space-y-6"
          >
            {/* Journal Form Toggle */}
            {!draft && (
              <Button
                onClick={openJournalForm}
                className="w-full h-16 rounded-[1.5rem] border-dashed border-2 bg-primary/5 hover:bg-primary/10 text-primary border-primary/20 font-bold text-lg active:scale-[0.98] transition-all"
              >
                <Plus className="h-6 w-6 mr-2" /> Écrire une nouvelle entrée
              </Button>
            )}

            {/* Journal Entry Form */}
            {draft && (
              <Card className="rounded-[2rem] bg-card/40 backdrop-blur-xl border-primary/10 overflow-hidden shadow-2xl shadow-primary/5">
                <CardHeader className="pb-3 flex flex-row items-center justify-between border-b border-primary/5">
                  <CardTitle className="text-xl font-heading">
                    {draft.editing ? "Modifier l'entrée" : "Nouvelle pensée"}
                  </CardTitle>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={closeJournalForm}
                    disabled={saving}
                    aria-label="Fermer le brouillon"
                    className="rounded-xl"
                  >
                    <X className="h-5 w-5" />
                  </Button>
                </CardHeader>
                <CardContent className="pt-6">
                  <form onSubmit={handleJournalSubmit} className="journal-paper space-y-6">
                    <Input
                      placeholder="Titre de votre journée"
                      value={draft.title}
                      onChange={(e) => updateDraft({ title: e.target.value })}
                      disabled={saving}
                      required
                      className="h-12 text-lg font-bold bg-transparent border-none focus-visible:ring-0 px-0"
                    />
                    <Textarea
                      placeholder="Cher journal..."
                      value={draft.content}
                      onChange={(e) => updateDraft({ content: e.target.value })}
                      disabled={saving}
                      required
                      className="min-h-[200px] text-base leading-relaxed bg-transparent border-none focus-visible:ring-0 px-0 resize-none"
                    />

                    <div className="space-y-3">
                      <p className="text-sm font-bold text-muted-foreground uppercase tracking-widest">
                        Humeur
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {moods.map((m) => (
                          <button
                            key={m.value}
                            type="button"
                            disabled={saving}
                            aria-pressed={draft.mood === m.value}
                            onClick={() =>
                              updateDraft({ mood: draft.mood === m.value ? "" : m.value })
                            }
                            className={cn(
                              "px-4 py-2 rounded-full text-xs font-bold transition-all duration-300",
                              draft.mood === m.value
                                ? "bg-primary text-foreground shadow-lg shadow-primary/20 scale-105"
                                : "bg-secondary/40 text-muted-foreground hover:bg-secondary/60",
                            )}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex gap-3 pt-4 border-t border-primary/5">
                      <Button
                        type="submit"
                        disabled={!online || saving}
                        className="rounded-2xl px-8 h-12 font-bold shadow-lg shadow-primary/20 active:scale-95 transition-all"
                      >
                        {draft.editing ? "Mettre à jour" : "Enregistrer"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={saving}
                        onClick={closeJournalForm}
                        className="rounded-2xl h-12 font-bold"
                      >
                        Annuler
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            )}

            {/* Journal Entries List */}
            <div className="space-y-4">
              {history.isLoading ? (
                <Skeleton className="h-32 rounded-2xl" />
              ) : entries.length === 0 && history.isSuccess ? (
                <div className="py-20 text-center space-y-4">
                  <div className="h-20 w-20 rounded-[2.5rem] bg-secondary/30 flex items-center justify-center mx-auto mb-4">
                    <BookOpen className="h-10 w-10 text-muted-foreground/30" />
                  </div>
                  <h3 className="text-xl font-bold">Votre journal est prêt</h3>
                  <p className="text-muted-foreground max-w-xs mx-auto">
                    Capturez vos moments, vos victoires et vos leçons dès
                    aujourd'hui.
                  </p>
                </div>
              ) : (
                entries.map((entry) => (
                  <JournalEntryCard
                    key={entry.id}
                    entry={entry}
                    moods={moods}
                    onEdit={handleJournalEdit}
                    onDelete={handleJournalDelete}
                    disableDelete={!online || saving}
                    getMoodInfo={getMoodInfo}
                  />
                ))
              )}
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="reflection"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="space-y-6"
          >
            {/* Reflection Question Card */}
            <Card className="rounded-[2rem] bg-gradient-to-br from-primary/10 via-primary/5 to-purple-500/10 border-primary/10 overflow-hidden shadow-xl">
              <CardContent className="p-8 space-y-6">
                <div className="flex items-center gap-2 text-primary font-bold text-xs uppercase tracking-[0.2em]">
                  <Sparkles className="h-4 w-4" /> Question du jour
                </div>
                <h2 className="text-2xl md:text-3xl font-heading font-extrabold leading-tight">
                  {reflection.question}
                </h2>
                <Textarea
                  value={reflection.answer}
                  onChange={(e) => setReflection({ ...reflection, answer: e.target.value })}
                  disabled={saving}
                  placeholder="Explorez cette question sans filtre..."
                  className="min-h-[150px] bg-background/50 border-none rounded-2xl p-4 focus-visible:ring-primary/20 text-lg leading-relaxed shadow-inner"
                />
                <div className="flex gap-3">
                  <Button
                    onClick={saveReflection}
                    disabled={!online || saving || !reflection.answer.trim()}
                    className="rounded-2xl px-8 h-12 font-bold shadow-lg shadow-primary/20"
                  >
                    <Send className="h-4 w-4 mr-2" /> Enregistrer
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={generateNewQuestion}
                    disabled={saving}
                    className="rounded-2xl h-12 font-bold"
                  >
                    <RefreshCw className="h-4 w-4 mr-2" /> Changer
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Reflection History */}
            <div className="space-y-4">
              <h3 className="text-sm font-bold uppercase tracking-widest text-muted-foreground px-2 flex items-center gap-2">
                <History className="h-4 w-4" /> Réflexions passées
              </h3>
              {history.isLoading && visibleReflections.length === 0 ? (
                <Skeleton className="h-32 rounded-2xl" />
              ) : visibleReflections.length === 0 && history.isSuccess ? (
                <div className="py-12 text-center text-muted-foreground text-sm font-medium">
                  Aucune réflexion enregistrée pour le moment.
                </div>
              ) : (
                visibleReflections.map((r) => (
                  <Card
                    key={r.id}
                    className="rounded-[2rem] bg-card/40 border-primary/5 hover:border-primary/20 transition-all duration-300"
                  >
                    <CardContent className="p-6 space-y-4">
                      <div className="flex justify-between items-start">
                        <Badge
                          variant="secondary"
                          className="bg-primary/5 text-primary border-none rounded-lg text-[10px] font-bold uppercase"
                        >
                          {format(new Date(r.created_at), "dd MMM yyyy", {
                            locale: fr,
                          })}
                        </Badge>
                        <div className="flex gap-1">
                          {reflectionEdit?.id === r.id ? (
                            <>
                              <Button
                                size="icon"
                                variant="ghost"
                                disabled={!online || saving}
                                aria-label="Enregistrer la modification"
                                onClick={updateReflection}
                              >
                                <Check className="h-4 w-4 text-green-500" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                disabled={saving}
                                aria-label="Annuler la modification"
                                onClick={() => setReflectionEdit(null)}
                              >
                                <X className="h-4 w-4" />
                              </Button>
                            </>
                          ) : (
                            <>
                              <Button
                                size="icon"
                                variant="ghost"
                                disabled={saving}
                                aria-label="Modifier la réflexion"
                                onClick={() => startReflectionEdit(r)}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                disabled={!online || saving}
                                aria-label="Supprimer la réflexion"
                                onClick={() => setDeleteReflectionId(r.id)}
                                className="text-destructive"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                      <p className="font-bold text-foreground/90">
                        {r.question}
                      </p>
                      {reflectionEdit?.id === r.id ? (
                        <Textarea
                          value={reflectionEdit.answer}
                          disabled={saving}
                          onChange={(e) => setReflectionEdit({ ...reflectionEdit, answer: e.target.value })}
                          className="min-h-[100px] bg-secondary/20 rounded-xl border-none focus-visible:ring-primary/10"
                          autoFocus
                        />
                      ) : (
                        <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">
                          {r.answer}
                        </p>
                      )}
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete confirmation */}
      <AlertDialog
        open={!!deleteReflectionId}
        onOpenChange={(open) => !open && setDeleteReflectionId(null)}
      >
        <AlertDialogContent className="rounded-[2rem]">
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer cette réflexion ?</AlertDialogTitle>
            <AlertDialogDescription>
              Cette action est irréversible.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl">
              Annuler
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={deleteReflection}
              disabled={!online || saving}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 rounded-xl"
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
