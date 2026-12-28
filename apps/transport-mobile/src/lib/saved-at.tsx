import { Banner } from '@vtp/mobile-core';
import { localTime, toNetworkIso } from '@vtp/shared-types';
import { useT } from '@/i18n/use-t';

/** Shown over a screen whose data is the copy saved on the phone (no signal, ADR-051). */
export function SavedAt({ savedAt }: { savedAt: string }) {
  const { t } = useT();
  return <Banner tone="warning">{t.savedAt(localTime(toNetworkIso(savedAt)))}</Banner>;
}
