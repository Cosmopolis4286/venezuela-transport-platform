import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Portal de operadores',
  robots: { index: false, follow: false },
};

/** Signed-in area. proxy.ts redirects visitors without a session; every page re-checks via the API. The sidebar lives in `(general)` (lists, account) and in each organization's layout. */
export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return children;
}
