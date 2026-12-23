# API rate limiting

The global NestJS throttler uses in-memory storage when `REDIS_URL` is absent. This is suitable only
for a single API process: counters are not shared across replicas and reset on restart.

Set `REDIS_URL` to a private Redis endpoint to share counters across API instances. The API uses an
atomic Lua script with Redis server time and sorted-set hit expirations, so concurrent requests from
different replicas cannot independently spend the same allowance. Tracker values are SHA-256 hashed
before they become Redis key names; route and throttler names remain namespaced.

When `REDIS_URL` is configured, Redis connection failure prevents the API from starting rather than
silently downgrading to per-process limits. Without it, startup logs a warning and uses the default
in-memory store. Do not expose Redis publicly; restrict network access and require authentication/TLS
for managed or remote Redis services.

For local Docker development, start Redis with `pnpm infra:up:redis` and configure the API container
with `REDIS_URL=redis://redis:6379`. When running the API directly on the host, use
`REDIS_URL=redis://127.0.0.1:6379`.
