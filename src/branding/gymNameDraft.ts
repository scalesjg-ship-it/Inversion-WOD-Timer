/** Gym name typed on TV. Empty drafts restore the saved name instead of writing a blank. */
export function committedGymName(draft: string, saved: string): string {
  const next = draft.trim().slice(0, 48);
  return next || saved;
}

export const GYM_NAME_SAVE_MS = 400;
