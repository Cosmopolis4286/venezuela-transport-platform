# Notes for AI coding agents

Monorepo: pnpm 10 workspace + Turborepo, Node 24. Apps in `apps/*`, shared code in `packages/*`.
Each app's `AGENTS.md` (Next.js, Expo) has framework-specific guidance — read it before editing
that app.

- Verify with `pnpm check` (lint, typecheck, tests) and `pnpm build`. API e2e:
  `pnpm infra:up && E2E_EXPECT_DATABASE=true pnpm test:e2e`.
- API is NestJS 12 **ESM**: relative imports need the `.js` suffix. Tests use Vitest.
- Mobile deps: `npx expo install <pkg>` inside the app folder (use `EXPO_OFFLINE=1` if
  api.expo.dev is unreachable). Routes live in `src/app/`.
- `@vtp/shared-types` must stay framework-free and is consumed from `dist/` — Turbo builds it first.
- Database: Drizzle ORM. Module tables go in `src/modules/<name>/<name>.schema.ts`, re-exported
  from `src/database/schema.ts`; then `pnpm db:generate --name=<change>` and commit
  `apps/api/drizzle/`. Never edit an applied migration.
- API routes are **private by default** (global `AuthGuard`); mark public ones with `@Public()`
  and get the caller with `@CurrentAuth()`. Use `ApiException` for errors with a stable code; when
  the code is too coarse (a 409), add a `reason` from `API_ERROR_REASONS` with its Spanish text in
  `API_ERROR_REASON_MESSAGES` (`ApiException.conflict(message, reason)`). Clients never match on
  `message`. Venezuelan time: `toNetworkIso`/`networkClock` from `@vtp/shared-types`.
- Organization routes use `@RequireOrganizationAccess(permission)`; roles and the permission
  matrix live in `packages/shared-types/src/api/organizations.ts`.
- Web (`apps/web`): pages that read the session render inside `<Suspense>` (Cache Components);
  call the API only from server code in `src/lib/server`; Server Actions return `FormState`; never
  pass functions from Server to Client Components.
- Mobile: session, API client and sign-in screens are shared in `@vtp/mobile-core` (TypeScript
  source, no build); feature screens stay in each app. Never store tokens outside `secureTokenStore`.
- Files go through `FileStorage` (`src/storage`), never `fs` directly; validate type by content.
- Implemented so far: identity (auth), audit, organizations, onboarding (KYC), network (stops, routes,
  fares, schedules, departure search), fleet (seat maps, vehicles), bookings (trips, seat holds, manifests,
  ticket validation), payments (exchange rates, `PaymentProvider` adapters, simulated provider until real
  ones exist; ADR-018/021), dispatch (vehicle and driver per trip, driver's trips), taxi (rides to and from terminals,
  first line to accept wins, paid to the driver for now), settlements (earnings per paid booking in the
  fare currency, commission, payouts, refund queue; ADR-024/025), notifications (Expo push + SMTP
  e-mail, ADR-026: call `NotificationsService.send/later` after the action, never inside its
  transaction), reports (read-only sales/occupancy per operator, platform metrics), fiscal (service-fee
  invoices, BCV rates, sales/purchases books; ADR-031), cash sales recorded by drivers (ADR-033), trip packs
  (ADR-035/057), the WhatsApp bot (ADR-038), the BCV rate job (ADR-048), retention purges. Suburban and
  on-demand rides (ADR-028..060): mototaxis, stretch rides, drivers online/nearby with location, "Conduce
  con VTP" independent drivers on a platform-run line (ADR-039..047: document renewals, SOS and ride
  sharing, rating suspension, commission, weekly payouts, debt payments), offline work in both apps
  (ADR-049..051) and the Casacoima features (ADR-052..060). Money admin routes need `finance.manage`
  (platform roles `admin` and `finance`); platform roles and permissions are in
  `PLATFORM_ROLE_PERMISSIONS`.
- Periodic jobs (`setInterval` in `onApplicationBootstrap`: widening taxi requests, trip reminders,
  document expiry, weekly payouts, BCV rates) skip `NODE_ENV=test`; e2e tests call `sweep()`/`run()`
  themselves. Record each item (unique index or a log table) so a job acts once even with several API
  instances.
- Passenger texts are translated (es source, en, pt-BR; see `docs/architecture/i18n.md`): add new
  strings to the dictionaries (`shared-types/src/i18n`, `mobile-core/src/i18n`,
  `apps/passenger-mobile/src/i18n`, `apps/web/src/i18n`), never inline. Public web pages live in
  `app/[lang]`; portal, admin and login in `app/(site)` (Spanish).
- Web forms: use `ActionForm` (pass `resetOnSuccess` only for "add" forms); a button that deletes, revokes,
  rejects, cancels or moves money takes `confirm="what happens"` on `SubmitButton` (ADR-282). Map API errors to
  Spanish with `failure(error, messages)` from `src/lib/server/form-actions.ts`.
- Legal documents live in `docs/legal` (drafts for a lawyer, placeholders in `empresa.json`). After
  editing one, run `pnpm --filter @vtp/web legal:build`; a material change bumps `version` there and
  `LEGAL_VERSION` in shared-types, and users are asked to accept it again. Account deletion
  (`DELETE /me`) anonymizes the user: update `account-deletion.service.ts` when a table gains
  personal data.
- Docs live in `docs/` (index: `docs/README.md`); update `.env.example` files and
  `docs/development/environment-variables.md` whenever configuration changes, the user guides in
  `docs/guides/` when screens change, and `docs/architecture/data-model.md` when tables change.
