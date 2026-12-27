import { describe, expect, it } from 'vitest';
import { onDemandAlerts } from './on-demand-alerts';

describe('onDemandAlerts', () => {
  it('says nothing when the line has fares and a driver online', () => {
    expect(onDemandAlerts({ fares: 2, drivers: 3, online: 1 })).toEqual([]);
  });
  it('flags a line without fares and without anyone to take requests', () => {
    const alerts = onDemandAlerts({ fares: 0, drivers: 0, online: 0 });
    expect(alerts).toHaveLength(2);
    expect(alerts[0]).toMatch(/ningún tramo/);
    expect(alerts[1]).toMatch(/No tienes conductores/);
  });
  it('says the drivers are offline when there are some', () => {
    expect(onDemandAlerts({ fares: 1, drivers: 2, online: 0 })).toEqual([
      'Ningún conductor está en línea: nadie verá las solicitudes.',
    ]);
  });
  it('does not warn about drivers when the owner is the one online', () => {
    expect(onDemandAlerts({ fares: 1, drivers: 0, online: 1 })).toEqual([]);
  });
  it('does not guess when the fares could not be read', () => {
    expect(onDemandAlerts({ fares: null, drivers: 1, online: 1 })).toEqual([]);
  });
});
