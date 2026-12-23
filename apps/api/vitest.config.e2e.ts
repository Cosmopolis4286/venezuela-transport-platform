import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    // The suite shares one address and one database: the per-IP budgets (ADR-206) would trip
    // across files. abuse-limits.e2e-spec.ts sets small ones for its own run.
    env: { OTP_MAX_PER_IP_HOUR: '100000', GUEST_MAX_PER_IP_HOUR: '100000' },
  },
});
