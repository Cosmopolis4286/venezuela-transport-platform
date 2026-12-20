/** `GET /river-transport` (public) and the answer of `PUT /admin/river-transport` (ADR-179). */
export interface RiverTransportSettings {
  /** Off by default: no boat routes or vehicles until an administrator turns it on. */
  enabled: boolean;
}

/** `PUT /admin/river-transport` */
export interface UpdateRiverTransportRequest {
  enabled: boolean;
}
