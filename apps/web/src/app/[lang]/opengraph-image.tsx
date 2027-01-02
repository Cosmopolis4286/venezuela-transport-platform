import { ImageResponse } from 'next/og';
import { localeFromSegment } from '@vtp/shared-types';
import { MESSAGES } from '@/i18n/messages';
import { getBrandForMetadata } from '@/lib/server/site';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'VTP';

/** The card shown when a link to the website is shared (WhatsApp, Facebook): name and tagline. */
export default async function OpenGraphImage({ params }: { params: Promise<{ lang: string }> }) {
  // A route handler: the language comes from `params` (root params are not available here).
  const t = MESSAGES[localeFromSegment((await params).lang) ?? 'es'];
  const brand = await getBrandForMetadata();
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        padding: 96,
        background: '#0f1f3d',
        color: '#ffffff',
      }}
    >
      <div style={{ fontSize: 120, fontWeight: 800, letterSpacing: -2 }}>{brand.name}</div>
      <div style={{ fontSize: 48, marginTop: 24, color: '#99f6e4' }}>{t.meta.description}</div>
    </div>,
    size,
  );
}
