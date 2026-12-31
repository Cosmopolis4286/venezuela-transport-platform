import { Button, Text } from '@vtp/mobile-core';
import * as Brightness from 'expo-brightness';
import { useKeepAwake } from 'expo-keep-awake';
import { useEffect, useState } from 'react';
import { Modal, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { QrCode } from '@/components/qr-code';
import { useT } from '@/i18n/use-t';

/**
 * The ticket's QR with a button that shows it full screen: big, on white, with the screen at full
 * brightness and awake, so the driver's scanner reads it at once (also in the sun).
 */
export function TicketQr({
  value,
  pin,
  name,
  seat,
}: {
  value: string;
  pin?: string | null;
  name?: string;
  seat?: string;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <QrCode value={value} />
      <Button variant="secondary" title={t.booking.qrFullScreen} onPress={() => setOpen(true)} />
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        {open ? (
          <FullScreenTicket
            value={value}
            pin={pin}
            name={name}
            seat={seat}
            onClose={() => setOpen(false)}
          />
        ) : null}
      </Modal>
    </>
  );
}

function FullScreenTicket({
  value,
  pin,
  name,
  seat,
  onClose,
}: {
  value: string;
  pin?: string | null;
  name?: string;
  seat?: string;
  onClose: () => void;
}) {
  const { t } = useT();
  const { width } = useWindowDimensions();
  useKeepAwake();
  useEffect(() => {
    // Restore the passenger's brightness even if the modal closes during the async read/set.
    let active = true;
    let previous: number | null = null;
    void (async () => {
      try {
        const original = await Brightness.getBrightnessAsync();
        if (!active) return;
        await Brightness.setBrightnessAsync(1);
        if (!active) {
          // Cleanup may have run while setBrightnessAsync was pending.
          await Brightness.setBrightnessAsync(original);
          return;
        }
        previous = original;
      } catch {
        // Some devices refuse: the QR is still shown.
      }
    })();
    return () => {
      active = false;
      if (previous !== null) void Brightness.setBrightnessAsync(previous).catch(() => undefined);
    };
  }, []);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#ffffff' }}>
      <View
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 20, padding: 24 }}
      >
        {seat || name ? (
          <View style={{ alignItems: 'center', gap: 2 }}>
            {seat ? (
              <Text style={{ color: '#14213d', fontSize: 14, fontWeight: '700' }}>{seat}</Text>
            ) : null}
            {name ? (
              <Text style={{ color: '#14213d', fontSize: 22, fontWeight: '700' }}>{name}</Text>
            ) : null}
          </View>
        ) : null}
        <QrCode value={value} size={Math.min(width - 48, 420)} />
        {pin ? (
          <Text
            accessibilityLabel={t.booking.pinA11y(pin)}
            style={{ color: '#14213d', fontSize: 28, fontWeight: '800', letterSpacing: 4 }}
          >
            {t.booking.pin(pin)}
          </Text>
        ) : null}
        <Text style={{ color: '#64748b', fontSize: 14, textAlign: 'center' }}>
          {t.booking.qrFullScreenHint}
        </Text>
      </View>
      <View style={{ padding: 24 }}>
        <Button title={t.booking.closeTicket} onPress={onClose} />
      </View>
    </SafeAreaView>
  );
}
