import { noticeTitle, type InboxNotice, type PushApp } from '@vtp/shared-types';
import { useCallback, useState } from 'react';
import { RefreshControl, Pressable, View } from 'react-native';
import { useI18n } from '../i18n/i18n-context';
import { Ionicons } from '@expo/vector-icons';
import { Button, Heading, ListScreen, OptionCard, SectionLabel } from '../ui/components';
import { EmptyState } from '../ui/empty-state';
import { cardRadius, spacing, useColors, useShadow } from '../ui/theme';
import { useInbox } from './use-inbox';
import { Text } from '../ui/text';

/** What the notice is about, in the shape a tapped push carries it (`{ bookingId: '…' }`). */
export function noticeData(notice: InboxNotice): Record<string, unknown> {
  return notice.reference ? { [notice.reference.key]: notice.reference.id } : {};
}

/**
 * The notices of this app (ADR-026 inbox), newest first: unread ones marked, each opens what it
 * is about through `onOpen`, with «mark all as read» and pull to refresh.
 */
type Row = { kind: 'day'; key: string; label: string } | { kind: 'notice'; notice: InboxNotice };

/**
 * «Today», «yesterday» or the date, in the language of the app. The two words come from our
 * dictionaries: Hermes (Android) has no `Intl.RelativeTimeFormat` and it crashed the screen.
 */
function dayLabel(
  iso: string,
  locale: string,
  words: { today: string; yesterday: string },
): string {
  const day = new Date(iso);
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((start(new Date()) - start(day)) / 86_400_000);
  if (diff === 0) return words.today;
  if (diff === 1) return words.yesterday;
  return new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(
    day,
  );
}

/** The notices in a flat list with a header row before each new day. */
function withDays(
  items: readonly InboxNotice[],
  locale: string,
  words: { today: string; yesterday: string },
): Row[] {
  const rows: Row[] = [];
  let last = '';
  for (const notice of items) {
    const label = dayLabel(notice.createdAt, locale, words);
    if (label !== last) {
      rows.push({ kind: 'day', key: `${label}-${notice.id}`, label });
      last = label;
    }
    rows.push({ kind: 'notice', notice });
  }
  return rows;
}

/**
 * The notices of this app (ADR-026 inbox), newest first and grouped by day: unread ones marked
 * with a dot, each opens what it is about through `onOpen`, with «mark all as read» and pull to
 * refresh.
 */
export function NoticeCenter({
  app,
  onOpen,
}: {
  app: PushApp;
  onOpen: (data: Record<string, unknown>) => void;
}) {
  const { locale, core } = useI18n();
  const t = core.notices;
  const colors = useColors();
  const shadow = useShadow();
  const { inbox, unread, reload, markRead } = useInbox(app);
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useCallback(async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }, [reload]);
  const items = inbox?.items ?? [];
  const rows = withDays(items, locale, core.notices);
  return (
    <ListScreen
      data={rows}
      keyExtractor={(row) => (row.kind === 'day' ? row.key : row.notice.id)}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
      header={
        <>
          <Heading>{core.notices.center}</Heading>
          {unread > 0 ? (
            <Button variant="secondary" title={t.markAll} onPress={() => void markRead()} />
          ) : inbox && items.length === 0 ? (
            <EmptyState
              icon="notifications-outline"
              title={t.centerEmpty}
              hint={t.centerEmptyHint}
            />
          ) : null}
        </>
      }
      renderItem={(row) =>
        row.kind === 'day' ? (
          <SectionLabel>{row.label}</SectionLabel>
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              if (!row.notice.read) void markRead(row.notice.ids);
              onOpen(noticeData(row.notice));
            }}
            style={[
              shadow,
              {
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.md,
                padding: spacing.md,
                borderRadius: cardRadius,
                backgroundColor: colors.card,
              },
            ]}
          >
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: 13,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: row.notice.read ? colors.surface : colors.primarySoft,
              }}
            >
              <Ionicons
                name={row.notice.read ? 'notifications-outline' : 'notifications'}
                size={20}
                color={row.notice.read ? colors.muted : colors.primary}
                accessibilityElementsHidden
              />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text
                style={{
                  color: colors.text,
                  fontSize: 15,
                  fontWeight: row.notice.read ? '500' : '700',
                }}
              >
                {noticeTitle(row.notice.kind, locale)}
                {row.notice.count > 1 ? `  ×${row.notice.count}` : ''}
              </Text>
              {row.notice.detail ? (
                <Text style={{ color: colors.muted, fontSize: 14 }}>{row.notice.detail}</Text>
              ) : null}
              <Text style={{ color: colors.faint, fontSize: 13 }}>
                {new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(
                  Date.parse(row.notice.createdAt),
                )}
              </Text>
            </View>
            {row.notice.read ? null : (
              <View
                style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: colors.primary }}
              />
            )}
          </Pressable>
        )
      }
    />
  );
}

/** The home screen's entry to the notices, with how many are unread. */
export function NoticesOption({ app, onPress }: { app: PushApp; onPress: () => void }) {
  const { core } = useI18n();
  const { unread } = useInbox(app);
  return (
    <OptionCard
      icon={unread > 0 ? 'notifications' : 'notifications-outline'}
      title={core.notices.center}
      subtitle={core.notices.unreadCount(unread)}
      onPress={onPress}
    />
  );
}
