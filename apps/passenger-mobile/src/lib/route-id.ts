/**
 * An id that came in a link (`vtp-passenger://booking/<id>`) or a notification. Ids are UUIDs, so
 * anything else (`../`, `?`, a very long text) is not an id: it never reaches a request path.
 */
export function safeRouteId(value: string | string[] | undefined): string | null {
  const id = Array.isArray(value) ? value[0] : value;
  return id && /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : null;
}
