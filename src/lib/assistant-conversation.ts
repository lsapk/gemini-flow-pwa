export interface AssistantMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  usedProductivityData: boolean;
  usedJournal: boolean;
}

export function readSavedConversation(
  raw: string | null,
  userId: string,
): AssistantMessage[] | null {
  if (!raw) return null;
  try {
    const snapshot = JSON.parse(raw);
    if (
      snapshot?.version !== 1 ||
      snapshot.userId !== userId ||
      !Array.isArray(snapshot.messages) ||
      snapshot.messages.length === 0 ||
      snapshot.messages.length % 2 !== 0 ||
      !snapshot.messages.every(
        (message: AssistantMessage, index: number) =>
          message &&
          typeof message.id === "string" &&
          message.role === (index % 2 === 0 ? "user" : "assistant") &&
          typeof message.content === "string" &&
          Boolean(message.content.trim()) &&
          typeof message.usedProductivityData === "boolean" &&
          typeof message.usedJournal === "boolean",
      )
    )
      return null;
    return snapshot.messages;
  } catch {
    return null;
  }
}

export function assistantHistory(
  messages: AssistantMessage[],
  options: { includeHistory: boolean; personalize: boolean; includeJournal: boolean },
) {
  if (!options.includeHistory) return [];
  let firstAllowed = 0;
  for (let index = messages.length - 2; index >= 0; index -= 2) {
    const user = messages[index];
    const assistant = messages[index + 1];
    if (
      ((user.usedJournal || assistant.usedJournal) && !options.includeJournal) ||
      ((user.usedProductivityData || assistant.usedProductivityData) && !options.personalize)
    ) {
      firstAllowed = index + 2;
      break;
    }
  }
  return messages
    .slice(firstAllowed)
    .slice(-10)
    .map(({ role, content }) => ({ role, content: content.slice(0, 4000) }));
}
