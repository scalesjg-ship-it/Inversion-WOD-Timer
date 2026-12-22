/** Vega reports `Platform.OS === 'kepler'`. TV layouts key off `Platform.isTV`. */
export function televisionMode(os: string, isTV: boolean | undefined): boolean {
  return isTV === true || os === 'kepler';
}
