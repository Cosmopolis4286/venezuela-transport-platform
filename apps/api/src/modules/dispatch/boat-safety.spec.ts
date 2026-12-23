import { describe, expect, it } from 'vitest';
import { boatSafetyProblem, type BoatSafetyInput } from './boat-safety.js';

const ready: BoatSafetyInput = {
  passengerCapacity: 12,
  lifeJackets: 12,
  seats: 12,
  documents: [
    { kind: 'boat_registration', expiresOn: '2027-06-30' },
    { kind: 'boat_navigability', expiresOn: '2027-06-30' },
  ],
  serviceDate: '2027-01-15',
};

describe('boatSafetyProblem', () => {
  it('lets a complete boat take a departure that fits it', () => {
    expect(boatSafetyProblem(ready)).toBeNull();
    expect(boatSafetyProblem({ ...ready, seats: 8 })).toBeNull();
  });

  it('needs the capacity written down and above the seats sold', () => {
    expect(boatSafetyProblem({ ...ready, passengerCapacity: null })?.reason).toBe(
      'VEHICLE_CAPACITY_MISSING',
    );
    expect(boatSafetyProblem({ ...ready, seats: 13 })?.reason).toBe('VEHICLE_CAPACITY_EXCEEDED');
  });

  it('needs a life jacket for every seat', () => {
    expect(boatSafetyProblem({ ...ready, lifeJackets: null })?.reason).toBe(
      'VEHICLE_LIFE_JACKETS_MISSING',
    );
    expect(boatSafetyProblem({ ...ready, lifeJackets: 11 })?.reason).toBe(
      'VEHICLE_LIFE_JACKETS_MISSING',
    );
    expect(boatSafetyProblem({ ...ready, lifeJackets: 20 })).toBeNull();
  });

  it('needs both papers, valid through the day of the trip', () => {
    expect(boatSafetyProblem({ ...ready, documents: [] })?.reason).toBe(
      'VEHICLE_BOAT_PAPERS_MISSING',
    );
    expect(boatSafetyProblem({ ...ready, documents: ready.documents.slice(0, 1) })?.reason).toBe(
      'VEHICLE_BOAT_PAPERS_MISSING',
    );
    const lastDay = ready.documents.map((d) => ({ ...d, expiresOn: '2027-01-15' }));
    expect(boatSafetyProblem({ ...ready, documents: lastDay })).toBeNull();
    const oneExpired = [ready.documents[0]!, { ...ready.documents[1]!, expiresOn: '2027-01-14' }];
    expect(boatSafetyProblem({ ...ready, documents: oneExpired })?.reason).toBe(
      'VEHICLE_BOAT_PAPERS_EXPIRED',
    );
  });

  it('does not accept road papers in place of the boat ones', () => {
    const road = [
      { kind: 'registration', expiresOn: '2027-06-30' },
      { kind: 'insurance', expiresOn: '2027-06-30' },
    ];
    expect(boatSafetyProblem({ ...ready, documents: road })?.reason).toBe(
      'VEHICLE_BOAT_PAPERS_MISSING',
    );
  });
});
