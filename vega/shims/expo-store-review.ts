export async function isAvailableAsync(): Promise<boolean> {
  return false;
}
export async function requestReview(): Promise<void> {}
export function hasAction(): Promise<boolean> {
  return Promise.resolve(false);
}
