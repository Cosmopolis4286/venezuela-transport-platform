import { Banner } from '@vtp/mobile-core';
import { localTime, longDate, toNetworkIso } from '@vtp/shared-types';
import { useT } from '@/i18n/use-t';

/** Shown over a screen whose data is the copy saved on the phone (no signal, ADR-051). */
export function SavedAt({ savedAt }: { savedAt?: string }) {
  const { t, locale } = useT();
  if (!savedAt) return null;
  const iso = toNetworkIso(savedAt);
  return <Banner tone="warning">{t.saved.savedAt(longDate(iso, locale), localTime(iso))}</Banner>;
}
