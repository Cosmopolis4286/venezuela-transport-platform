// Aggregates the Drizzle table definitions of every feature module.
// Each module owns its tables in src/modules/<name>/<name>.schema.ts and is re-exported here.
// After changing a schema run `pnpm db:generate --name=<change>` and commit apps/api/drizzle/.
export * from '../modules/identity/identity.schema.js';
export * from '../modules/audit/audit.schema.js';
export * from '../modules/platform-roles/platform-roles.schema.js';
export * from '../modules/organizations/organizations.schema.js';
export * from '../modules/onboarding/onboarding.schema.js';
export * from '../modules/fleet/fleet.schema.js';
export * from '../modules/network/network.schema.js';
export * from '../modules/bookings/bookings.schema.js';
export * from '../modules/bookings/offline-incidents.schema.js';
export * from '../modules/trip-packs/trip-packs.schema.js';
export * from '../modules/payments/payments.schema.js';
export * from '../modules/taxi/taxi.schema.js';
export * from '../modules/settlements/settlements.schema.js';
export * from '../modules/notifications/notifications.schema.js';
export * from '../modules/fiscal/fiscal.schema.js';
export * from '../modules/cash-sales/cash-sales.schema.js';
export * from '../modules/field-devices/field-devices.schema.js';
export * from '../modules/trip-closures/trip-closures.schema.js';
export * from '../modules/parcels/parcels.schema.js';
export * from '../modules/waitlist/waitlist.schema.js';
export * from '../modules/whatsapp/whatsapp.schema.js';
export * from '../modules/telegram/telegram.schema.js';
export * from '../modules/reviews/reviews.schema.js';
export * from '../modules/road-reports/road-reports.schema.js';
export * from '../modules/driver-tools/driver-tools.schema.js';
export * from '../modules/driver-levels/driver-levels.schema.js';
export * from '../modules/credentials/credentials.schema.js';
export * from '../modules/terminal-links/terminal-links.schema.js';
export * from '../modules/history/history.schema.js';
export * from '../modules/referrals/referrals.schema.js';
export * from '../modules/help/help.schema.js';
export * from '../modules/site/site.schema.js';
export * from '../modules/tourism/tourism.schema.js';
export * from '../modules/waitlist/search-alerts.schema.js';
export * from '../modules/reports/reports.schema.js';
