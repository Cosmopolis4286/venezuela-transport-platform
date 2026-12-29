import { noticeTitle, type InboxNotice, type PushApp } from '@vtp/shared-types';
import { useCallback, useState, type ComponentProps } from 'react';
import { RefreshControl, Pressable, View } from 'react-native';
import { useI18n } from '../i18n/i18n-context';
import { Ionicons } from '@expo/vector-icons';
import { Heading, ListScreen, OptionCard, SectionLabel } from '../ui/components';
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

type IconName = ComponentProps<typeof Ionicons>['name'];

/** An icon and a colour for the kind of notice, so the list reads at a glance. */
function noticeIcon(kind: string): {
  name: IconName;
  tone: 'primary' | 'warning' | 'danger' | 'success';
} {
  if (/safety|connection_at_risk|sos|vehicle_unavailable/.test(kind))
    return { name: 'shield-checkmark-outline', tone: 'danger' };
  if (/rejected|cancelled|expired|no_show|no_driver|released|suspended/.test(kind))
    return { name: 'alert-circle-outline', tone: 'warning' };
  if (/payment|refund|payout|debt|profitability|advance|balance|commission/.test(kind))
    return { name: 'cash-outline', tone: 'success' };
  if (/taxi|ride/.test(kind)) return { name: 'car-outline', tone: 'primary' };
  if (/booking|pack|waitlist/.test(kind)) return { name: 'ticket-outline', tone: 'primary' };
  if (/trip|departure|driver_at_stop/.test(kind)) return { name: 'bus-outline', tone: 'primary' };
  if (/document|maintenance|application|organization|invitation/.test(kind))
    return { name: 'document-text-outline', tone: 'warning' };
  if (/road|service/.test(kind)) return { name: 'warning-outline', tone: 'warning' };
  if (/support|problem/.test(kind)) return { name: 'chatbubbles-outline', tone: 'primary' };
  if (/referral|goals|level|reward/.test(kind)) return { name: 'gift-outline', tone: 'success' };
  return { name: 'notifications-outline', tone: 'primary' };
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
          {inbox && items.length > 0 ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: spacing.md,
              }}
            >
              <Text
                style={{ color: unread > 0 ? colors.primary : colors.muted, fontWeight: '700' }}
              >
                {t.unreadCount(unread)}
              </Text>
              {unread > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t.markAll}
                  hitSlop={8}
                  onPress={() => void markRead()}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
                >
                  <Ionicons
                    name="checkmark-done"
                    size={18}
                    color={colors.primary}
                    accessibilityElementsHidden
                  />
                  <Text style={{ color: colors.primary, fontWeight: '700' }}>{t.markAll}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {inbox && items.length === 0 ? (
            <EmptyState
              icon="notifications-outline"
              title={t.centerEmpty}
              hint={t.centerEmptyHint}
            />
          ) : null}
        </>
      }
      renderItem={(row) => {
        if (row.kind === 'day') return <SectionLabel>{row.label}</SectionLabel>;
        const notice = row.notice;
        const unreadRow = !notice.read;
        const icon = noticeIcon(notice.kind);
        const tile = {
          primary: [colors.primarySoft, colors.primary],
          warning: [colors.warningSurface, colors.warning],
          danger: [colors.dangerSurface, colors.danger],
          success: [colors.successSurface, colors.success],
        }[icon.tone];
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${noticeTitle(notice.kind, locale)}${unreadRow ? '. ' + t.unreadCount(1) : ''}`}
            android_ripple={{ color: colors.primarySoft }}
            onPress={() => {
              if (unreadRow) void markRead(notice.ids);
              onOpen(noticeData(notice));
            }}
            style={[
              unreadRow ? shadow : {},
              {
                flexDirection: 'row',
                alignItems: 'flex-start',
                gap: spacing.md,
                padding: spacing.md,
                borderRadius: cardRadius,
                borderWidth: 1,
                borderColor: unreadRow ? colors.primary : colors.border,
                backgroundColor: unreadRow ? colors.card : colors.background,
              },
            ]}
          >
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 14,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: unreadRow ? tile[0] : colors.surface,
              }}
            >
              <Ionicons
                name={icon.name}
                size={22}
                color={unreadRow ? tile[1] : colors.muted}
                accessibilityElementsHidden
              />
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <Text
                  numberOfLines={2}
                  style={{
                    flex: 1,
                    color: colors.text,
                    fontSize: 15,
                    fontWeight: unreadRow ? '700' : '500',
                  }}
                >
                  {noticeTitle(notice.kind, locale)}
                </Text>
                {notice.count > 1 ? (
                  <View
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 2,
                      borderRadius: 10,
                      backgroundColor: colors.primarySoft,
                    }}
                  >
                    <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '800' }}>
                      ×{notice.count}
                    </Text>
                  </View>
                ) : null}
              </View>
              {notice.detail ? (
                <Text numberOfLines={3} style={{ color: colors.muted, fontSize: 14 }}>
                  {notice.detail}
                </Text>
              ) : null}
              <Text style={{ color: colors.faint, fontSize: 12 }}>
                {new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(
                  Date.parse(notice.createdAt),
                )}
              </Text>
            </View>
            {unreadRow ? (
              <View
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 5,
                  marginTop: 6,
                  backgroundColor: colors.primary,
                }}
              />
            ) : null}
          </Pressable>
        );
      }}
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
      badge={unread}
      onPress={onPress}
    />
  );
}
