/** A gym wall clock stays on every TV screen, not only while the timer is running. */
export function holdsTvScreenAwake(tv: boolean, appState: string | null | undefined): boolean {
  return tv && appState === 'active';
}
