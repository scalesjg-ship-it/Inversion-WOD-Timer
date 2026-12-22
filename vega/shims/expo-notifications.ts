/** System notifications stay off on television. The scheduler never loads this on TV. */
export function setNotificationHandler(): void {}
export async function getPermissionsAsync(): Promise<{ granted: boolean }> {
  return { granted: false };
}
export async function requestPermissionsAsync(): Promise<{ granted: boolean }> {
  return { granted: false };
}
export async function setNotificationChannelAsync(): Promise<void> {}
export async function scheduleNotificationAsync(): Promise<string> {
  return '';
}
export async function cancelScheduledNotificationAsync(): Promise<void> {}
export async function getAllScheduledNotificationsAsync(): Promise<[]> {
  return [];
}
export const AndroidImportance = { HIGH: 4, DEFAULT: 3 };
export const SchedulableTriggerInputTypes = { TIME_INTERVAL: 'timeInterval', DATE: 'date' };
