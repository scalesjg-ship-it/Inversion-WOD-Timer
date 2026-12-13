import { useEffect } from 'react';

import { rememberReviewInstall } from './prompt';

/** Records the first-launch clock on iPhone. It never asks for a rating. */
export function StoreReviewLaunch() {
  useEffect(() => {
    rememberReviewInstall();
  }, []);
  return null;
}
