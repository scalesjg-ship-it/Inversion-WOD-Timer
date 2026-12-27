import { useEffect, useState } from 'react';

import type { HolidayId } from './holidayCalendar';
import { getHolidayPreview, subscribeHolidayPreview } from './holidayPreview';

export function useHolidayPreview(): HolidayId | null {
  const [preview, setPreview] = useState(() => getHolidayPreview());
  useEffect(() => subscribeHolidayPreview(() => setPreview(getHolidayPreview())), []);
  return preview;
}
