import { NoticeCenter } from '@vtp/mobile-core';
import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { openNotice } from '@/lib/open-notice';

/** The notices of this app: each opens what it is about. */
export default function Notices() {
  const router = useRouter();
  const open = useCallback((data: Record<string, unknown>) => openNotice(router, data), [router]);
  return <NoticeCenter app="transport" onOpen={open} />;
}
