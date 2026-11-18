import type { Json } from "../integrations/supabase/types.ts";

export const accountBackupLimit = 4 * 1024 * 1024;
export const accountTables = [
  "tasks", "goals", "habits", "journal_entries", "focus_sessions",
  "habit_completions", "daily_reflections", "subtasks", "subobjectives",
] as const;
const studentSections = ["modules", "assessments", "deadlines", "calendar_events"] as const;

function object(value: unknown): value is { [key: string]: Json } {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function previewAccountBackup(contents: string) {
  if (new TextEncoder().encode(contents).length > accountBackupLimit)
    throw new Error("Ce fichier dépasse 4 Mio.");
  const raw: unknown = JSON.parse(contents);
  if (!object(raw) || raw.version !== 1 ||
      (raw.format !== undefined && raw.format !== "deepflow-account") ||
      !accountTables.some((name) => Array.isArray(raw[name]))) {
    throw new Error("Choisissez un export de compte Deepflow.");
  }
  const ownerIds = new Set<Json>();
  let count = 0;
  function collect(value: Json | undefined) {
    if (value === undefined) return;
    if (!Array.isArray(value) || value.some((entry) => !object(entry) || typeof entry.id !== "string"))
      throw new Error("Certains enregistrements du fichier sont invalides.");
    count += value.length;
    value.forEach((entry) => {
      if (object(entry) && typeof entry.user_id === "string") ownerIds.add(entry.user_id);
    });
  }
  for (const name of accountTables) collect(raw[name]);
  if (raw.student !== undefined && !object(raw.student)) throw new Error("Les données étudiantes du fichier sont invalides.");
  if (object(raw.student)) {
    for (const name of studentSections) collect(raw.student[name]);
    if (object(raw.student.profile)) count++;
  }
  if (count > 20_000) throw new Error("Le fichier contient plus de 20 000 enregistrements.");
  if (ownerIds.size > 1) throw new Error("Le fichier contient des données de plusieurs comptes.");
  return {
    count,
    backup: {
      ...raw,
      format: "deepflow-account",
      source_user_id: raw.source_user_id ?? ownerIds.values().next().value ?? null,
    } satisfies Json,
  };
}
