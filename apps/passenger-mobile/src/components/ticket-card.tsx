import { useColors } from '@vtp/mobile-core';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

/**
 * VenRuta-style ticket: a navy strip with the seat, the passenger, a dashed tear line, and the
 * code below. The QR keeps its own white box (see QrCode) so scanners read it in any theme.
 */
export function TicketCard({
  seat,
  name,
  document,
  badge,
  children,
}: {
  seat: string;
  name: string;
  document: string;
  /** e.g. the "boarded" badge, shown in the strip. */
  badge?: ReactNode;
  children: ReactNode;
}) {
  const colors = useColors();
  return (
    <View style={[styles.ticket, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={[styles.strip, { backgroundColor: colors.brand }]}>
        <View style={styles.stripText}>
          <Text style={[styles.seat, { color: colors.brandText }]}>{seat}</Text>
          <Text style={[styles.name, { color: colors.brandText }]}>{name}</Text>
          <Text style={{ color: colors.brandText, opacity: 0.85 }}>{document}</Text>
        </View>
        {badge}
      </View>
      <View style={[styles.tear, { borderColor: colors.border }]} />
      <View style={styles.body}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  ticket: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 20, overflow: 'hidden' },
  strip: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 18 },
  stripText: { flex: 1, gap: 2 },
  seat: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', opacity: 0.85 },
  name: { fontSize: 22, fontWeight: '800', letterSpacing: -0.2 },
  tear: { borderTopWidth: 2, borderStyle: 'dashed' },
  body: { padding: 16, gap: 12, alignItems: 'center' },
});
