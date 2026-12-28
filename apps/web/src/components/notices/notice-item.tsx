'use client';

import { NOTIFICATION_KIND_CATEGORY, type InboxNotice } from '@vtp/shared-types';
import { Check, SlidersHorizontal } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { takeEmergencyOfRide } from '@/app/(site)/notices-actions';
import { lastSeenText } from '@/lib/devices';
import { noticeHref } from '@/lib/notice-links';
import { NOTICE_TONE_CLASSES, noticeStyle, noticeTitle } from '@/lib/notice-style';
import { cn } from '@/lib/utils';

/**
 * One notice of the bell or of the notices page: an icon by kind (red when urgent), the title,
 * what it is about, how long ago, and the actions that make sense for it: open it, take an
 * emergency, mark it read, adjust that kind of notice. The row opens what it is about when it has
 * a place to go; without one it just marks itself read.
 */
export function NoticeItem({
  notice,
  now,
  onRead,
  onOpen,
}: {
  notice: InboxNotice;
  now: number;
  onRead: (ids: string[]) => void;
  /** Called after opening (the bell closes itself). */
  onOpen?: () => void;
}) {
  const href = noticeHref(notice);
  const { icon: Icon, tone } = noticeStyle(notice.kind);
  const [taking, setTaking] = useState<'idle' | 'busy'>('idle');
  const [answer, setAnswer] = useState<{ ok: boolean; message: string } | null>(null);
  const emergencyRide =
    notice.kind === 'safety_alert' && notice.reference?.key === 'rideId' && !notice.read
      ? notice.reference.id
      : null;
  const canAdjust = NOTIFICATION_KIND_CATEGORY[notice.kind] !== null;

  const body = (
    <>
      <span
        aria-hidden
        className={cn(
          'mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full',
          NOTICE_TONE_CLASSES[tone],
        )}
      >
        <Icon className="h-4 w-4" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={cn('text-sm', notice.read ? 'font-normal' : 'font-semibold')}>
          {noticeTitle(notice)}
          {notice.count > 1 ? (
            <span className="ml-1.5 rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
              ×{notice.count}
            </span>
          ) : null}
        </span>
        {notice.detail ? <span className="text-xs text-foreground/80">{notice.detail}</span> : null}
        <span className="text-xs text-muted-foreground">{lastSeenText(notice.createdAt, now)}</span>
      </span>
      {!notice.read ? (
        <span aria-label="Sin leer" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-primary" />
      ) : null}
    </>
  );
  const row = 'flex min-w-0 flex-1 items-start gap-3 px-4 py-3 text-left hover:bg-muted';
  const small =
    'inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:outline-none';

  return (
    <div className={cn(tone === 'urgent' && !notice.read && 'bg-destructive/5')}>
      {href ? (
        <Link
          href={href}
          className={row}
          onClick={() => {
            if (!notice.read) onRead(notice.ids);
            onOpen?.();
          }}
        >
          {body}
        </Link>
      ) : (
        <button type="button" className={row} onClick={() => !notice.read && onRead(notice.ids)}>
          {body}
        </button>
      )}
      {emergencyRide || !notice.read || canAdjust ? (
        <div className="flex flex-wrap items-center gap-1 px-4 pb-2 pl-15">
          {emergencyRide ? (
            <button
              type="button"
              disabled={taking === 'busy' || answer?.ok === true}
              className={cn(small, 'bg-destructive text-white hover:bg-destructive/90')}
              onClick={() => {
                setTaking('busy');
                void takeEmergencyOfRide(emergencyRide).then((result) => {
                  setAnswer(result);
                  setTaking('idle');
                  if (result.ok) onRead(notice.ids);
                });
              }}
            >
              {taking === 'busy' ? 'Tomando…' : 'Tomar la alerta'}
            </button>
          ) : null}
          {!notice.read ? (
            <button
              type="button"
              className={cn(small, 'text-muted-foreground')}
              onClick={() => onRead(notice.ids)}
            >
              <Check className="h-3.5 w-3.5" aria-hidden />
              Marcar como leído
            </button>
          ) : null}
          {canAdjust ? (
            <Link
              href="/portal/account/notifications"
              className={cn(small, 'text-muted-foreground')}
              onClick={() => onOpen?.()}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
              Ajustar estos avisos
            </Link>
          ) : null}
        </div>
      ) : null}
      {answer ? (
        <p
          role="status"
          className={cn(
            'px-4 pb-2 pl-15 text-xs',
            answer.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-destructive',
          )}
        >
          {answer.message}
        </p>
      ) : null}
    </div>
  );
}
