import { noticeTitle, type InboxNotice, type PushApp } from '@vtp/shared-types';
import { useCallback, useState } from 'react';
import { RefreshControl, Pressable, Text, View } from 'react-native';
import { useI18n } from '../i18n/i18n-context';
import { Button, ListScreen, OptionCard } from '../ui/components';
import { EmptyState } from '../ui/empty-state';
import { radius, spacing, useColors, useShadow } from '../ui/theme';
import { useInbox } from './use-inbox';

/** What the notice is about, in the shape a tapped push carries it (`{ bookingId: '…' }`). */
export function noticeData(notice: InboxNotice): Record<string, unknown> {
  return notice.reference ? { [notice.reference.key]: notice.reference.id } : {};
}

/**
 * The notices of this app (ADR-026 inbox), newest first: unread ones marked, each opens what it
 * is about through `onOpen`, with «mark all as read» and pull to refresh.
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
  return (
    <ListScreen
      data={items}
      keyExtractor={(notice) => notice.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
      header={
        unread > 0 ? (
          <Button variant="secondary" title={t.markAll} onPress={() => void markRead()} />
        ) : inbox && items.length === 0 ? (
          <EmptyState icon="notifications-outline" title={t.centerEmpty} hint={t.centerEmptyHint} />
        ) : undefined
      }
      renderItem={(notice) => (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            if (!notice.read) void markRead(notice.ids);
            onOpen(noticeData(notice));
          }}
          style={[
            shadow,
            {
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.md,
              padding: spacing.lg,
              borderWidth: 1,
              borderRadius: radius,
              backgroundColor: colors.card,
              borderColor: notice.read ? colors.border : colors.primary,
            },
          ]}
        >
          <View
            style={{
              width: 10,
              height: 10,
              borderRadius: 5,
              backgroundColor: notice.read ? 'transparent' : colors.primary,
            }}
          />
          <View style={{ flex: 1, gap: 2 }}>
            <Text
              style={{
                color: colors.text,
                fontSize: 16,
                fontWeight: notice.read ? '400' : '700',
              }}
            >
              {noticeTitle(notice.kind, locale)}
              {notice.count > 1 ? `  ×${notice.count}` : ''}
            </Text>
            {notice.detail ? (
              <Text style={{ color: colors.text, fontSize: 14 }}>{notice.detail}</Text>
            ) : null}
            <Text style={{ color: colors.muted, fontSize: 13 }}>
              {new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
                Date.parse(notice.createdAt),
              )}
            </Text>
          </View>
        </Pressable>
      )}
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
