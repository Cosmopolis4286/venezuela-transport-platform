import { Badge, Banner, Body, Button, Card, Field, Row, Subheading } from '@vtp/mobile-core';
import {
  minorBoardingNotice,
  networkClock,
  normalizePin,
  WAIT_AT_STOP_MINUTES,
} from '@vtp/shared-types';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { useT } from '@/i18n/use-t';
import { clock, waitLeft, type PickupStop } from './pickup';
import { ResultCard } from './result-card';
import { useTicketCheck } from './use-ticket-check';

/**
 * The passenger says their 4-digit PIN and the driver types it (ADR-052): checked online, or with
 * the tickets saved on the phone when there is no signal.
 */
export function PinCheck({
  organizationId,
  tripId,
  onBoarded,
}: {
  organizationId: string;
  tripId: string;
  onBoarded: () => void;
}) {
  const { t } = useT();
  const [pin, setPin] = useState('');
  const { validate, reset, result, error, busy, offline, listAt } = useTicketCheck(organizationId);
  const ready = normalizePin(pin) !== null;

  const check = async () => {
    await validate({ tripId, pin });
    onBoarded();
  };
  const next = () => {
    reset();
    setPin('');
  };

  return (
    <Card>
      <Subheading>{t.pickup.pinTitle}</Subheading>
      {result || error ? (
        <>
          {error ? <Banner tone="error">{error}</Banner> : null}
          {result && offline ? (
            <Banner tone="info">{t.pickup.offlineChecked(listAt ?? '')}</Banner>
          ) : null}
          {result ? <ResultCard result={result} /> : null}
          <Button title={t.pickup.nextPassenger} onPress={next} />
        </>
      ) : (
        <>
          <Field
            label={t.pickup.pinLabel}
            value={pin}
            onChangeText={setPin}
            keyboardType="number-pad"
            maxLength={4}
            placeholder="0427"
          />
          <Button
            title={t.pickup.validatePin}
            loading={busy}
            disabled={!ready}
            onPress={() => void check()}
          />
        </>
      )}
    </Card>
  );
}

/**
 * One stop of the pickup list (ADR-052): who boards there, and "Llegué" to tell them the car
 * waits {@link WAIT_AT_STOP_MINUTES} minutes, with the countdown.
 */
export function PickupStopCard({
  pickup,
  arrivedAt,
  now,
  canArrive,
  busy,
  notice,
  onArrive,
}: {
  pickup: PickupStop;
  /** When the driver said "Llegué" here (from the API, or on this phone without signal). */
  arrivedAt: string | null;
  now: number;
  canArrive: boolean;
  busy: boolean;
  notice: string | null;
  onArrive: () => void;
}) {
  const { t, locale } = useT();
  const left = arrivedAt ? waitLeft(arrivedAt, now) : 0;
  const boarding = pickup.waiting.length + pickup.boarded.length + pickup.unpaid.length;
  return (
    <Card>
      <Row>
        <Subheading>{pickup.stop.name}</Subheading>
        {pickup.waiting.length ? (
          <Badge label={t.pickup.toBoard(pickup.waiting.length)} tone="warning" />
        ) : boarding ? (
          <Badge label={t.pickup.allOnBoard} tone="success" />
        ) : null}
      </Row>
      {pickup.alighting ? <Body muted>{t.pickup.alightHere(pickup.alighting)}</Body> : null}
      {pickup.waiting.map((p) => (
        <View key={p.seatNumber} style={{ gap: 4 }}>
          <Body>
            {t.pickup.seat(p.seatNumber, `${p.firstName} ${p.lastName}`)}
            {p.minor ? t.pickup.minor : ''}
          </Body>
          {p.minor ? <Body muted>{minorBoardingNotice(p.minorAuthorized, locale)}</Body> : null}
          {p.pickup ? (
            <>
              <Body muted>{t.pickup.atDoor(p.pickup.reference)}</Body>
              {p.pickup.latitude !== null && p.pickup.longitude !== null ? (
                <Button
                  variant="link"
                  title={t.pickup.viewMap}
                  onPress={() =>
                    void Linking.openURL(
                      `https://www.google.com/maps/search/?api=1&query=${p.pickup!.latitude},${p.pickup!.longitude}`,
                    )
                  }
                />
              ) : null}
            </>
          ) : null}
        </View>
      ))}
      {pickup.boarded.map((p) => (
        <Body key={p.seatNumber} muted>
          {t.pickup.seat(p.seatNumber, `${p.firstName} ${p.lastName}`)} ·{' '}
          {t.pickup.boardedAt(networkClock(p.boardedAt!))}
        </Body>
      ))}
      {pickup.unpaid.map((p) => (
        <Body key={p.seatNumber} muted>
          {t.pickup.seat(p.seatNumber, `${p.firstName} ${p.lastName}`)} · {t.pickup.unpaid}
        </Body>
      ))}
      {arrivedAt ? (
        left > 0 ? (
          <Banner tone="warning">{t.pickup.waiting(clock(left), WAIT_AT_STOP_MINUTES)}</Banner>
        ) : (
          <Body muted>{t.pickup.waitDone(networkClock(arrivedAt))}</Body>
        )
      ) : canArrive && pickup.waiting.length ? (
        <Button
          variant="secondary"
          title={t.pickup.arrive(WAIT_AT_STOP_MINUTES)}
          loading={busy}
          onPress={onArrive}
        />
      ) : null}
      {notice ? <Body muted>{notice}</Body> : null}
    </Card>
  );
}
