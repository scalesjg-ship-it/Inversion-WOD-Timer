/** Gym name typed on TV. Empty drafts restore the saved name instead of writing a blank. */
export function committedGymName(draft: string, saved: string): string {
  const next = draft.trim().slice(0, 48);
  return next || saved;
}

export const GYM_NAME_SAVE_MS = 400;

/**
 * Name to save while the TV gym-name field is being edited.
 * Returns null for a blank draft so the field stays empty while the user
 * clears it and types a replacement. The saved name is kept, not overwritten.
 */
export function gymNameDraftToSave(draft: string): string | null {
  const next = draft.trim().slice(0, 48);
  return next || null;
}
