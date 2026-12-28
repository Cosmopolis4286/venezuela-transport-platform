import { networkClock, type BookingLive, type Locale } from '@vtp/shared-types';

const copy: Record<
  Locale,
  {
    title: string;
    unavailable: string;
    notStarted: string;
    paused: string;
    noSignal: string;
    sharing: string;
    arrived: string;
    openMap: string;
    updated: (time: string) => string;
    eta: (earliest: string, latest: string) => string;
  }
> = {
  es: {
    title: 'Seguimiento GPS del vehículo',
    unavailable: 'Esta línea no ofrece ubicación en tiempo real.',
    notStarted: 'El conductor aún no ha marcado la salida.',
    paused: 'El conductor pausó el envío de su ubicación.',
    noSignal: 'No recibimos una ubicación reciente. Se actualizará cuando vuelva la señal GPS.',
    sharing: 'El conductor está compartiendo la ubicación del vehículo.',
    arrived: 'El conductor registró la llegada del vehículo.',
    openMap: 'Ver ubicación en el mapa',
    updated: (time) => `Última ubicación GPS: ${time}.`,
    eta: (earliest, latest) => `Llegada estimada entre ${earliest} y ${latest} (GPS).`,
  },
  en: {
    title: 'Vehicle GPS tracking',
    unavailable: 'This line does not offer live location.',
    notStarted: 'The driver has not marked the departure yet.',
    paused: 'The driver paused location sharing.',
    noSignal: 'We have not received a recent location. GPS will update when the signal returns.',
    sharing: 'The driver is sharing the vehicle location.',
    arrived: 'The driver marked the vehicle as arrived.',
    openMap: 'View location on map',
    updated: (time) => `Last GPS location: ${time}.`,
    eta: (earliest, latest) => `Estimated arrival between ${earliest} and ${latest} (GPS).`,
  },
  'pt-BR': {
    title: 'Rastreamento GPS do veículo',
    unavailable: 'Esta linha não oferece localização em tempo real.',
    notStarted: 'O motorista ainda não marcou a saída.',
    paused: 'O motorista pausou o compartilhamento da localização.',
    noSignal: 'Não recebemos uma localização recente. O GPS será atualizado quando o sinal voltar.',
    sharing: 'O motorista está compartilhando a localização do veículo.',
    arrived: 'O motorista registrou a chegada do veículo.',
    openMap: 'Ver localização no mapa',
    updated: (time) => `Última localização GPS: ${time}.`,
    eta: (earliest, latest) => `Chegada estimada entre ${earliest} e ${latest} (GPS).`,
  },
};

export function BookingLivePanel({ live, locale }: { live: BookingLive; locale: Locale }) {
  const t = copy[locale];
  const status = {
    unavailable: t.unavailable,
    not_started: t.notStarted,
    paused: t.paused,
    no_signal: t.noSignal,
    sharing: t.sharing,
    arrived: t.arrived,
  }[live.status];

  return (
    <section aria-labelledby="booking-live-title" className="rounded-xl border p-4 sm:p-5">
      <h2 id="booking-live-title" className="mb-2 text-lg font-semibold">
        {t.title}
      </h2>
      <p className="text-sm text-muted-foreground">{status}</p>
      {live.position ? (
        <>
          <p className="mt-2 text-sm text-muted-foreground">
            {t.updated(networkClock(live.position.updatedAt))}
          </p>
          <a
            className="mt-3 inline-flex text-sm font-medium text-primary underline underline-offset-4"
            href={`https://www.openstreetmap.org/?mlat=${live.position.latitude}&mlon=${live.position.longitude}#map=16/${live.position.latitude}/${live.position.longitude}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t.openMap}
          </a>
        </>
      ) : null}
      {live.eta ? (
        <p className="mt-2 text-sm font-medium">
          {t.eta(networkClock(live.eta.earliestAt), networkClock(live.eta.latestAt))}
        </p>
      ) : null}
    </section>
  );
}
