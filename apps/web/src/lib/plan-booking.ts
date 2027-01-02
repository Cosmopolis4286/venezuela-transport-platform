/** A plan leg is bookable only after the carrier confirms it and no service notice blocks it. */
export function canBookPlanDeparture(departure: {
  operationalStatus: string;
  serviceNotice?: unknown | null;
}): boolean {
  return departure.operationalStatus === 'confirmed' && !departure.serviceNotice;
}
