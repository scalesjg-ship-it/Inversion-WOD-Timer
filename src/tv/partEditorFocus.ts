import type { TimerMode } from '@/src/timer/types';

/**
 * The control that Down leaves to reach Save part, and that Up from Save part
 * returns to. Lead-in is absent while editing a part, and it used to be this
 * control. Null when the screen is not a part editor.
 */
export type PartEditorExit = 'cap' | 'time' | 'rounds' | 'warning';

export function partEditorExitField(mode: TimerMode): PartEditorExit | null {
  switch (mode) {
    case 'forTime':
      return 'cap';
    case 'amrap':
      return 'time';
    case 'emom':
      return 'rounds';
    case 'intervals':
      return 'warning';
    case 'countdown':
      return 'time';
    case 'multi':
      return null;
    default: {
      const unexpected: never = mode;
      return unexpected;
    }
  }
}
