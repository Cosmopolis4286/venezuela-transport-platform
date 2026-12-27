/**
 * Why a taxi or moto line is not getting requests, in the order to fix it (ADR-314). `fares` is
 * null when the line's fares could not be read, which says nothing.
 */
export function onDemandAlerts(input: {
  fares: number | null;
  /** Members with the driver role (the owner may also drive, and is in the board but not here). */
  drivers: number;
  /** Anyone taking requests right now in the transport app, the owner included. */
  online: number;
}): string[] {
  const alerts: string[] = [];
  if (input.fares === 0) {
    alerts.push('No cobras ningún tramo todavía: sin tarifa, no te llega ninguna solicitud.');
  }
  // The board lists the owner as a driver (they may drive their own line), so «no drivers» is
  // counted by the driver role; an owner who is online is taking requests and needs no warning.
  if (input.online === 0) {
    alerts.push(
      input.drivers === 0
        ? 'No tienes conductores: invítalos desde «Equipo», o conéctate tú en la app, para que tomen solicitudes.'
        : 'Ningún conductor está en línea: nadie verá las solicitudes.',
    );
  }
  return alerts;
}
