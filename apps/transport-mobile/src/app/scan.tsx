import {
  Banner,
  Body,
  Button,
  Card,
  Field,
  Hero,
  Screen,
  Subheading,
  useColors,
} from '@vtp/mobile-core';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useT } from '@/i18n/use-t';
import { OFFLINE_LIST_STALE_MS } from '@/lib/offline-tickets';
import { ResultCard } from '@/lib/result-card';
import { useTicketCheck } from '@/lib/use-ticket-check';

/** The same code read again within this time is ignored (the camera reports it many times). */
const REPEAT_MS = 4000;
/**
 * Boarding: scan the passenger's QR (or type the booking code and seat) and show at once whether
 * they may board. The first valid scan marks the passenger as boarded.
 */
export default function ScanScreen() {
  const { t } = useT();
  const { organizationId, name } = useLocalSearchParams<{
    organizationId: string;
    name?: string;
  }>();
  const colors = useColors();
  const [permission, requestPermission] = useCameraPermissions();
  const [code, setCode] = useState('');
  const [seat, setSeat] = useState('');
  const lastScan = useRef<{ data: string; at: number } | null>(null);
  // Camera callbacks can arrive several times before React commits the busy state. Keep a
  // synchronous lock so two different QR codes cannot start concurrent boarding validations.
  const scanInFlight = useRef(false);
  // The line's tickets stay on the phone to check them without signal (ADR-049).
  const { validate, reset, result, error, busy, offline, saved, listAt } =
    useTicketCheck(organizationId);
  // Re-checked every minute: a list kept too long may miss tickets sold later.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const stale =
    saved.list !== null && now - Date.parse(saved.list.generatedAt) > OFFLINE_LIST_STALE_MS;

  const onScanned = ({ data }: BarcodeScanningResult) => {
    const now = Date.now();
    const last = lastScan.current;
    if (
      scanInFlight.current ||
      busy ||
      result ||
      error ||
      (last && last.data === data && now - last.at < REPEAT_MS)
    ) {
      return;
    }
    lastScan.current = { data, at: now };
    scanInFlight.current = true;
    void validate({ qr: data });
  };

  const next = () => {
    scanInFlight.current = false;
    reset();
    setCode('');
    setSeat('');
  };

  const showing = result !== null || error !== null;
  const canScan = !busy && !showing;

  return (
    <Screen>
      <Hero title={t.scan.title} subtitle={name ?? undefined} />
      <Body muted>
        {saved.list ? t.scan.saved(saved.list.tickets.length, listAt ?? '') : t.scan.saving}
        {saved.pending.length ? t.scan.toSend(saved.pending.length) : ''}
      </Body>
      {stale ? <Banner tone="warning">{t.scan.stale}</Banner> : null}

      {showing ? (
        <>
          {error ? <Banner tone="error">{error}</Banner> : null}
          {result && offline ? (
            <Banner tone="info">{t.pickup.offlineChecked(listAt ?? '')}</Banner>
          ) : null}
          {result ? <ResultCard result={result} /> : null}
          <Button title={t.scan.next} size="large" icon="scan" onPress={next} />
        </>
      ) : (
        <>
          <Subheading>{t.scan.scanQr}</Subheading>
          {!permission ? null : permission.granted ? (
            <View
              accessible
              accessibilityRole="image"
              accessibilityLabel={t.scan.scanQr}
              accessibilityHint={t.scan.typeCode}
              style={{
                height: 320,
                borderRadius: 20,
                overflow: 'hidden',
                backgroundColor: colors.surface,
              }}
            >
              <CameraView
                style={{ flex: 1 }}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={canScan ? onScanned : undefined}
              />
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  alignSelf: 'center',
                  top: 50,
                  width: 220,
                  height: 220,
                  justifyContent: 'space-between',
                }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <View
                    style={{
                      width: 34,
                      height: 34,
                      borderTopWidth: 4,
                      borderLeftWidth: 4,
                      borderColor: colors.brand,
                      borderTopLeftRadius: 12,
                    }}
                  />
                  <View
                    style={{
                      width: 34,
                      height: 34,
                      borderTopWidth: 4,
                      borderRightWidth: 4,
                      borderColor: colors.brand,
                      borderTopRightRadius: 12,
                    }}
                  />
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <View
                    style={{
                      width: 34,
                      height: 34,
                      borderBottomWidth: 4,
                      borderLeftWidth: 4,
                      borderColor: colors.brand,
                      borderBottomLeftRadius: 12,
                    }}
                  />
                  <View
                    style={{
                      width: 34,
                      height: 34,
                      borderBottomWidth: 4,
                      borderRightWidth: 4,
                      borderColor: colors.brand,
                      borderBottomRightRadius: 12,
                    }}
                  />
                </View>
              </View>
            </View>
          ) : (
            <Card>
              <Body>{t.scan.cameraNeeded}</Body>
              {permission.canAskAgain ? (
                <Button title={t.scan.allowCamera} onPress={() => void requestPermission()} />
              ) : (
                <Body muted>{t.scan.cameraSettings}</Body>
              )}
            </Card>
          )}
          {busy ? <Body muted>{t.scan.validating}</Body> : null}

          <Subheading>{t.scan.cantRead}</Subheading>
          <Body muted>{t.scan.typeCode}</Body>
          <Field
            label={t.scan.bookingCode}
            value={code}
            onChangeText={setCode}
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder="VTP-7K3QXA"
          />
          <Field
            label={t.scan.seat}
            value={seat}
            onChangeText={setSeat}
            autoCapitalize="characters"
            placeholder="12"
          />
          <Button
            title={t.scan.validate}
            variant="secondary"
            loading={busy}
            disabled={!code.trim() || !seat.trim()}
            onPress={() => void validate({ bookingCode: code, seatNumber: seat })}
          />
        </>
      )}
    </Screen>
  );
}
