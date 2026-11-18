export const journalDraftKey = (userId: string) =>
  `deepflow_journal_draft_v1_${userId}`;

export const aiConversationKey = (userId: string) =>
  `deepflow_ai_conversation_${userId}`;

export const focusSessionKey = (userId: string) =>
  `deepflow_focus_v2_${userId}`;

export function clearPrivateWorkspaceStorage(userId: string) {
  try {
    sessionStorage.removeItem(journalDraftKey(userId));
  } catch {
    // Other storage areas may still be available.
  }
  for (const key of [aiConversationKey(userId), focusSessionKey(userId)]) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Restricted browser storage must not prevent sign-out.
    }
  }
}
