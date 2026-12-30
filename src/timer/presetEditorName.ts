/**
 * Name to save from the TV preset editor.
 * The Vega keyboard can close before React state receives the last
 * onChangeText, so prefer the text the keyboard submits when it has one.
 * A blank submitted value does not replace a draft the user already typed,
 * and a draft the user cleared stays blank so Save can ask for a name.
 */
export function presetEditorName(draft: string, submitted?: string | null): string {
  if (submitted != null && submitted.trim() !== '') return submitted;
  return draft;
}
