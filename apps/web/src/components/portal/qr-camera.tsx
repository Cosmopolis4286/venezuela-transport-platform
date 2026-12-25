'use client';

import { Camera, CameraOff, ScanLine } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { isRepeatScan } from '@/lib/ticket-scan';
import { cn } from '@/lib/utils';

/** The part of the browser's barcode reader this component uses (Chrome and Edge). */
interface BarcodeReader {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeReader;
  }
}

/** Frames per second the camera is read at: enough to catch a QR and light on a cheap phone. */
const SCAN_FPS = 8;
/** Width the frame is shrunk to before decoding; QR codes survive it and phones keep cool. */
const DECODE_WIDTH = 640;

/**
 * A camera that reads QR codes, for a computer or a phone (ADR-278): the rear camera through
 * `getUserMedia`, decoded with the browser's `BarcodeDetector` when it has one and with `jsQR`
 * (loaded only then) when not. The same code is ignored for a few seconds, the camera stops when
 * the page is hidden or the component leaves, and while `paused` frames are not read (a result is
 * on screen). Where the camera cannot open, it says why and the page's typed forms still work.
 */
export function QrCamera({
  onScan,
  paused = false,
  hint = 'Apunta la cámara al código QR.',
}: {
  onScan: (data: string) => void;
  paused?: boolean;
  hint?: string;
}) {
  const [on, setOn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const last = useRef<{ data: string; at: number } | null>(null);
  // The reading loop looks at these without being restarted on every change.
  const pausedRef = useRef(paused);
  const handler = useRef(onScan);
  useEffect(() => {
    pausedRef.current = paused;
    handler.current = onScan;
  }, [paused, onScan]);

  useEffect(() => {
    if (!on) return;
    const element = video.current;
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    let stopped = false;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });

    const run = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
      } catch {
        setError(
          'No se pudo abrir la cámara. Permite el acceso en el navegador o escribe el código.',
        );
        setOn(false);
        return;
      }
      if (stopped || !element) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      element.srcObject = stream;
      await element.play().catch(() => undefined);
      let reader: BarcodeReader | undefined;
      try {
        reader = window.BarcodeDetector
          ? new window.BarcodeDetector({ formats: ['qr_code'] })
          : undefined;
      } catch {
        reader = undefined;
      }
      // The fallback is loaded only when the browser has no reader of its own.
      const decoder = reader ? null : (await import('jsqr')).default;

      const read = async () => {
        if (stopped) return;
        timer = window.setTimeout(read, 1000 / SCAN_FPS);
        if (pausedRef.current || element.readyState < 2 || !element.videoWidth) return;
        let data: string | undefined;
        if (reader) {
          data = (await reader.detect(element).catch(() => []))[0]?.rawValue;
        } else if (decoder && context) {
          const width = Math.min(DECODE_WIDTH, element.videoWidth);
          canvas.width = width;
          canvas.height = Math.round((element.videoHeight / element.videoWidth) * width);
          context.drawImage(element, 0, 0, canvas.width, canvas.height);
          const image = context.getImageData(0, 0, canvas.width, canvas.height);
          data = decoder(image.data, image.width, image.height, {
            inversionAttempts: 'dontInvert',
          })?.data;
        }
        if (!data || pausedRef.current) return;
        const now = Date.now();
        if (isRepeatScan(last.current, data, now)) return;
        last.current = { data, at: now };
        handler.current(data);
      };
      void read();
    };
    void run();

    // A phone that locks or switches app must not keep the camera on.
    const onHidden = () => {
      if (document.hidden) setOn(false);
    };
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onHidden);
      if (timer) window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      if (element) element.srcObject = null;
    };
  }, [on]);

  return (
    <div className="flex flex-col gap-3">
      <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-black">
        <video
          ref={video}
          playsInline
          muted
          className={cn('h-full w-full object-cover', !on && 'hidden')}
        />
        {on ? (
          <div className="pointer-events-none absolute inset-8 rounded-xl border-4 border-white/70" />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-white">
            {error ? <CameraOff className="size-10" /> : <ScanLine className="size-10" />}
            <p className="text-sm">{error ?? hint}</p>
          </div>
        )}
      </div>
      <Button
        type="button"
        size="lg"
        className="h-12 text-base"
        variant={on ? 'outline' : 'default'}
        onClick={() => {
          setError(null);
          if (!on && !navigator.mediaDevices?.getUserMedia) {
            setError(
              'Este navegador no puede abrir la cámara (hace falta una conexión segura, https). Escribe el código.',
            );
            return;
          }
          last.current = null;
          setOn((value) => !value);
        }}
      >
        <Camera /> {on ? 'Apagar la cámara' : 'Encender la cámara'}
      </Button>
    </div>
  );
}
