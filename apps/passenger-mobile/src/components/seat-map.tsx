import { useColors, Text } from '@vtp/mobile-core';
import { effectiveBody, effectiveDriver, seatGrid, type TripAvailability } from '@vtp/shared-types';
import { Pressable, StyleSheet, View } from 'react-native';
import { useT } from '@/i18n/use-t';

/** How round the nose of each vehicle is and how far the first row sits from the windshield. */
const NOSE = {
  car: { radius: 46, top: 34 },
  suv: { radius: 38, top: 30 },
  van: { radius: 28, top: 26 },
  bus: { radius: 32, top: 14 },
} as const;

/**
 * Seat map of a trip drawn as the vehicle it is (ADR-346): a rounded nose with a windshield, wheels
 * at the sides and a steering wheel where the driver sits. Taken seats are disabled, selected ones
 * highlighted. Departures without a map get one made from the seat count (a car for four seats, a
 * van for fifteen…).
 */
export function SeatMap({
  trip,
  selected,
  onToggle,
}: {
  trip: TripAvailability;
  selected: string[];
  onToggle: (seat: string) => void;
}) {
  const colors = useColors();
  const { t } = useT();
  const layout = seatGrid(trip);
  const body = effectiveBody(layout);
  const driver = effectiveDriver(layout);
  const nose = NOSE[body];
  const taken = new Set(trip.takenSeats);

  return (
    <View style={styles.wrap}>
      <View style={styles.decks}>
        {Array.from({ length: layout.decks }, (_, deck) => (
          <View key={deck} style={styles.deck}>
            {layout.decks > 1 ? (
              <Text style={[styles.deckLabel, { color: colors.text }]}>
                {t.seatMap.decks[deck]}
              </Text>
            ) : null}
            <View style={styles.vehicle}>
              {[0.22, 0.78].map((at) => (
                <View
                  key={at}
                  style={[
                    styles.wheel,
                    { left: -3, top: `${at * 100}%`, backgroundColor: colors.muted },
                  ]}
                />
              ))}
              {[0.22, 0.78].map((at) => (
                <View
                  key={`r${at}`}
                  style={[
                    styles.wheel,
                    { right: -3, top: `${at * 100}%`, backgroundColor: colors.muted },
                  ]}
                />
              ))}
              <View
                style={[
                  styles.body,
                  {
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                    borderTopLeftRadius: nose.radius,
                    borderTopRightRadius: nose.radius,
                    paddingTop: nose.top,
                  },
                ]}
              >
                <View style={[styles.windshield, { borderColor: colors.border }]} />
                {body === 'bus' && deck === 0 ? (
                  <View style={styles.cab}>
                    <Text style={{ fontSize: 20, color: colors.muted }}>◎</Text>
                  </View>
                ) : null}
                {Array.from({ length: layout.rows }, (_, row) => (
                  <View key={row} style={styles.row}>
                    {Array.from({ length: layout.columns }, (_, column) => {
                      const seat = layout.seats.find(
                        (s) => s.deck === deck && s.row === row && s.column === column,
                      );
                      if (!seat) {
                        const isDriver =
                          deck === 0 && driver?.row === row && driver.column === column;
                        return (
                          <View key={column} style={styles.cell}>
                            {isDriver ? (
                              <Text
                                accessibilityLabel={t.seatMap.driver}
                                style={{ fontSize: 22, color: colors.muted }}
                              >
                                ◎
                              </Text>
                            ) : null}
                          </View>
                        );
                      }
                      const isTaken = taken.has(seat.number);
                      const isSelected = selected.includes(seat.number);
                      return (
                        <Pressable
                          key={column}
                          accessibilityRole="button"
                          accessibilityLabel={t.seatMap.seatA11y(
                            seat.number,
                            isTaken ? 'taken' : isSelected ? 'selected' : 'free',
                          )}
                          accessibilityState={{ disabled: isTaken, selected: isSelected }}
                          disabled={isTaken}
                          onPress={() => onToggle(seat.number)}
                          style={[
                            styles.cell,
                            styles.seat,
                            {
                              borderColor: isSelected ? colors.primary : colors.border,
                              backgroundColor: isTaken
                                ? colors.border
                                : isSelected
                                  ? colors.primary
                                  : colors.card,
                            },
                          ]}
                        >
                          <Text
                            rigid
                            style={{
                              fontSize: 13,
                              fontWeight: '700',
                              color: isSelected
                                ? colors.primaryText
                                : isTaken
                                  ? colors.muted
                                  : colors.text,
                            }}
                          >
                            {seat.number}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
              </View>
            </View>
          </View>
        ))}
      </View>
      <View style={styles.legend} accessibilityElementsHidden>
        {(
          [
            ['free', colors.card, colors.border, t.seatMap.legendFree],
            ['selected', colors.primary, colors.primary, t.seatMap.legendSelected],
            ['taken', colors.border, colors.border, t.seatMap.legendTaken],
          ] as const
        ).map(([key, fill, line, label]) => (
          <View key={key} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: fill, borderColor: line }]} />
            <Text style={{ color: colors.muted, fontSize: 13 }}>{label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  legend: { flexDirection: 'row', justifyContent: 'center', gap: 16, flexWrap: 'wrap' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 14, height: 14, borderRadius: 4, borderWidth: 1 },
  decks: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, justifyContent: 'center' },
  deck: { gap: 6, alignItems: 'center' },
  deckLabel: { fontSize: 13, fontWeight: '600' },
  vehicle: { marginHorizontal: 8 },
  body: {
    borderWidth: 2,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    paddingHorizontal: 12,
    paddingBottom: 14,
    gap: 6,
  },
  windshield: {
    position: 'absolute',
    top: 8,
    alignSelf: 'center',
    width: '62%',
    height: 10,
    borderWidth: 1,
    borderRadius: 6,
    backgroundColor: '#dbeafe99',
  },
  wheel: { position: 'absolute', width: 7, height: 34, borderRadius: 4, marginTop: -17 },
  cab: { alignItems: 'flex-start', paddingBottom: 2 },
  row: { flexDirection: 'row', gap: 6 },
  cell: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  seat: { borderWidth: 1, borderRadius: 12 },
});
