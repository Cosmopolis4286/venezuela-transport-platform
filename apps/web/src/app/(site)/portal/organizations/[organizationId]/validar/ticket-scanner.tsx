'use client';

import {
  localTime,
  networkClock,
  minorBoardingNotice,
  ticketVerdict,
  type TicketValidation,
  type ValidateTicketRequest,
} from '@vtp/shared-types';
import { Check, TriangleAlert, X } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { QrCamera } from '@/components/portal/qr-camera';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { requestFromPin, requestFromScan, requestFromTyped } from '@/lib/ticket-scan';
import { cn } from '@/lib/utils';
import { validateTicket } from './actions';

export interface ScannerTrip {
  id: string;
  label: string;
}

interface Entry {
  key: number;
  ok: boolean;
  title: string;
  who: string;
  at: string;
}

const MAX_HISTORY = 8;

/** A short tone and a buzz so the person at the door does not have to look at the screen. */
function feedback(ok: boolean) {
  try {
    navigator.vibrate?.(ok ? 60 : [120, 60, 120]);
  } catch {
    // Not every browser can vibrate.
  }
  try {
    const context = new AudioContext();
    const tone = context.createOscillator();
    const gain = context.createGain();
    tone.frequency.value = ok ? 880 : 220;
    gain.gain.value = 0.08;
    tone.connect(gain).connect(context.destination);
    tone.start();
    tone.stop(context.currentTime + (ok ? 0.12 : 0.3));
    tone.onended = () => void context.close();
  } catch {
    // No sound without a user gesture or on a muted device: the screen still says it.
  }
}

/**
 * Validates tickets at boarding from the browser, on a computer or on a phone: with the camera, a
 * code and seat typed in, or the PIN the passenger says. The camera reads the QR on the passenger's
 * screen or paper; where the browser cannot open it (no HTTPS, permission denied, an old browser)
 * the typed forms still work.
 */
export function TicketScanner({
  organizationId,
  trips,
  tripId,
}: {
  organizationId: string;
  trips: ScannerTrip[];
  tripId: string;
}) {
  const [mode, setMode] = useState<'camera' | 'code' | 'pin'>('camera');
  const [busy, setBusy] = useState(false);
  const [validation, setValidation] = useState<TicketValidation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<Entry[]>([]);
  const [trip, setTrip] = useState(tripId || trips[0]?.id || '');
  const counter = useRef(0);
  // While a result is on screen the camera does not read the next ticket.
  const holding = busy || validation !== null || error !== null;

  const send = useCallback(
    async (request: ValidateTicketRequest) => {
      setBusy(true);
      setError(null);
      const outcome = await validateTicket(organizationId, request);
      setBusy(false);
      if (!outcome.ok) {
        setValidation(null);
        setError(outcome.message);
        feedback(false);
        return;
      }
      const v = outcome.validation;
      const verdict = ticketVerdict(v);
      setValidation(v);
      feedback(verdict.ok);
      counter.current += 1;
      setHistory((all) =>
        [
          {
            key: counter.current,
            ok: verdict.ok,
            title: verdict.title,
            who: `${v.passengerName} · puesto ${v.seatNumber}`,
            at: networkClock(new Date()),
          },
          ...all,
        ].slice(0, MAX_HISTORY),
      );
    },
    [organizationId],
  );

  const next = () => {
    setValidation(null);
    setError(null);
  };

  // A code read by the camera: a ticket of VTP, or a message when it is something else.
  const onScan = useCallback(
    (data: string) => {
      const request = requestFromScan(data);
      if (!request) {
        setError('Ese código no es un boleto de VTP.');
        feedback(false);
        return;
      }
      void send(request);
    },
    [send],
  );

  const submitTyped = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const parsed =
      mode === 'pin'
        ? requestFromPin(trip, String(form.get('pin') ?? ''))
        : requestFromTyped(String(form.get('code') ?? ''), String(form.get('seat') ?? ''));
    if ('error' in parsed) {
      setError(parsed.error);
      return;
    }
    void send(parsed.request);
  };

  const verdict = validation ? ticketVerdict(validation) : null;

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      <div aria-live="assertive" className="flex flex-col gap-3">
        {error ? (
          <Alert variant="destructive" className="flex flex-col gap-3 text-base">
            <span className="flex items-center gap-2 font-semibold">
              <X className="size-5" /> {error}
            </span>
            <Button type="button" variant="outline" onClick={next}>
              Seguir
            </Button>
          </Alert>
        ) : null}
        {validation && verdict ? (
          <Card
            className={cn(
              'border-2',
              verdict.tone === 'success' && 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950',
              verdict.tone === 'warning' && 'border-amber-500 bg-amber-50 dark:bg-amber-950',
              verdict.tone === 'error' && 'border-red-600 bg-red-50 dark:bg-red-950',
            )}
          >
            <CardContent className="flex flex-col gap-3 p-5">
              <CardTitle className="flex items-center gap-2 text-xl">
                {verdict.ok ? <Check className="size-6" /> : <TriangleAlert className="size-6" />}
                {verdict.title}
              </CardTitle>
              {verdict.detail ? <p className="text-base">{verdict.detail}</p> : null}
              {validation.minor ? (
                <p className="rounded-md bg-amber-100 dark:bg-amber-500/15 p-2 text-sm text-amber-900 dark:text-amber-300">
                  {minorBoardingNotice(validation.minorAuthorized)}
                </p>
              ) : null}
              <div>
                <p className="text-lg font-semibold">{validation.passengerName}</p>
                <p className="text-sm">{validation.documentNumber}</p>
                <p className="text-sm text-muted-foreground">
                  Puesto {validation.seatNumber} · {validation.bookingCode}
                </p>
                <p className="text-sm text-muted-foreground">
                  {validation.from.city} → {validation.to.city} · sale{' '}
                  {localTime(validation.departsAt)} · {validation.route.name}
                </p>
              </div>
              <Button type="button" size="lg" className="h-12 text-base" onClick={next}>
                Siguiente pasajero
              </Button>
            </CardContent>
          </Card>
        ) : null}
      </div>

      <Tabs
        value={mode}
        onValueChange={(value) => {
          setMode(value as typeof mode);
          next();
        }}
      >
        <TabsList className="grid h-12 w-full grid-cols-3">
          <TabsTrigger value="camera" className="h-10">
            Cámara
          </TabsTrigger>
          <TabsTrigger value="code" className="h-10">
            Código y puesto
          </TabsTrigger>
          <TabsTrigger value="pin" className="h-10">
            PIN
          </TabsTrigger>
        </TabsList>

        <TabsContent value="camera">
          <QrCamera
            onScan={onScan}
            paused={holding}
            hint="Apunta la cámara al QR del boleto del pasajero."
          />
        </TabsContent>

        <TabsContent value="code">
          <form onSubmit={submitTyped} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-sm font-medium">
              Código de la reserva
              <Input
                name="code"
                placeholder="VTP-7K3QXA"
                autoCapitalize="characters"
                autoComplete="off"
                autoCorrect="off"
                maxLength={10}
                className="h-12 text-base uppercase"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">
              Puesto
              <Input
                name="seat"
                inputMode="numeric"
                autoComplete="off"
                maxLength={4}
                className="h-12 text-base"
              />
            </label>
            <Button type="submit" size="lg" className="h-12 text-base" disabled={busy}>
              {busy ? 'Validando…' : 'Validar boleto'}
            </Button>
          </form>
        </TabsContent>

        <TabsContent value="pin">
          <form onSubmit={submitTyped} className="flex flex-col gap-3">
            {trips.length > 0 ? (
              <label className="flex flex-col gap-1 text-sm font-medium">
                Salida
                <select
                  value={trip}
                  onChange={(event) => setTrip(event.target.value)}
                  className="h-12 rounded-md border bg-background px-3 text-base"
                >
                  {trips.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="flex flex-col gap-1 text-sm font-medium">
              PIN de 4 dígitos que dice el pasajero
              <Input
                name="pin"
                inputMode="numeric"
                autoComplete="off"
                maxLength={5}
                className="h-12 text-center text-2xl tracking-widest"
              />
            </label>
            <Button type="submit" size="lg" className="h-12 text-base" disabled={busy || !trip}>
              {busy ? 'Validando…' : 'Validar PIN'}
            </Button>
          </form>
        </TabsContent>
      </Tabs>

      {history.length > 0 ? (
        <Card>
          <CardContent className="flex flex-col gap-2 p-4">
            <CardTitle className="text-base">Esta sesión</CardTitle>
            <ul className="flex flex-col gap-1 text-sm">
              {history.map((entry) => (
                <li key={entry.key} className="flex items-start gap-2">
                  {entry.ok ? (
                    <Check className="mt-0.5 size-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  ) : (
                    <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400" />
                  )}
                  <span>
                    <span className="font-medium">{entry.who}</span>
                    <span className="text-muted-foreground">
                      {' '}
                      · {entry.title} · {entry.at}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
