export function validatePlan(value: unknown) {
  function invalid(): never { throw new Error("Invalid plan"); }
  if (!value || typeof value !== "object") return invalid();
  const raw = value as Record<string, unknown>;
  if (typeof raw.summary !== "string" || !raw.summary.trim() || raw.summary.length > 1800 ||
      !Array.isArray(raw.actions) || raw.actions.length > 24) return invalid();
  const actions = raw.actions.map((item: Record<string, unknown>) => {
    if (!item || !["task","habit","goal","focus","event"].includes(String(item.type)) ||
        typeof item.type !== "string" || typeof item.title !== "string" || !item.title.trim() ||
        item.title.length > 200) return invalid();
    const date = item.date;
    if (date != null && (typeof date !== "string" || !/^20\d\d-\d\d-\d\d$/.test(date) ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date)) return invalid();
    if (item.type === "event" && !date) return invalid();
    if (item.type === "habit" && !["daily","weekly"].includes(String(item.frequency))) return invalid();
    return { type:item.type, title:item.title.trim(), date:typeof date === "string" ? date : null,
      frequency:item.frequency === "weekly" ? "weekly" : "daily",
      details:typeof item.details === "string" ? item.details.slice(0,600) : "" };
  });
  return {summary:raw.summary.trim(),actions};
}
