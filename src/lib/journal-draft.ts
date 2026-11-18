export interface JournalDraft {
  id: string;
  editing: boolean;
  title: string;
  content: string;
  mood: string;
}

export interface ReflectionDraft {
  id: string;
  question: string;
  answer: string;
}

export interface ReflectionEdit extends ReflectionDraft {
  created_at: string;
}

export interface JournalDrafts {
  activeTab: "journal" | "reflection";
  entry: JournalDraft | null;
  reflection: ReflectionDraft | null;
  reflectionEdit: ReflectionEdit | null;
}

function validReflection(value: unknown): value is ReflectionDraft {
  if (!value || typeof value !== "object") return false;
  const { id, question, answer } = value as ReflectionDraft;
  return typeof id === "string" && typeof question === "string" && typeof answer === "string";
}

export function readJournalDrafts(raw: string | null, userId: string): JournalDrafts | null {
  if (!raw) return null;
  try {
    const snapshot = JSON.parse(raw);
    if (snapshot?.version !== 1 || snapshot.userId !== userId) return null;
    const { activeTab, entry, reflection } = snapshot;
    const reflectionEdit: ReflectionEdit | null = snapshot.reflectionEdit ?? null;
    if (activeTab !== "journal" && activeTab !== "reflection") return null;
    if (entry !== null && (
      !entry || typeof entry.id !== "string" || typeof entry.editing !== "boolean" ||
      typeof entry.title !== "string" || typeof entry.content !== "string" ||
      typeof entry.mood !== "string"
    )) return null;
    if (reflection !== null && !validReflection(reflection)) return null;
    if (reflectionEdit !== null && (
      !validReflection(reflectionEdit) || typeof reflectionEdit.created_at !== "string" ||
      !Number.isFinite(Date.parse(reflectionEdit.created_at))
    )) return null;
    return { activeTab, entry, reflection, reflectionEdit };
  } catch {
    return null;
  }
}
