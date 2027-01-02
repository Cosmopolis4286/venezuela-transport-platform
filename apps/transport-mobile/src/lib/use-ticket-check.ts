import { ApiError, useAuth, userMessage } from '@vtp/mobile-core';
import {
  networkClock,
  normalizePin,
  ticketIdFromQr,
  type OfflineTicket,
  type TicketValidation,
  type ValidateTicketRequest,
} from '@vtp/shared-types';
import { useRef, useState } from 'react';
import { noSignal, withTimeout } from './no-signal';
import { updateOffline, useOfflineSync, useOfflineTickets } from './offline-store';
import {
  checkOffline,
  withBoarding,
  withOnlineBoarding,
  type OfflineTickets,
} from './offline-tickets';
import { useT } from '@/i18n/use-t';
import { ticketErrorMessage } from './ticket-result';

/** The ticket on the saved list that an online answer was about, to not accept it again here. */
function savedTicketOf(
  saved: OfflineTickets,
  body: ValidateTicketRequest,
  validation: TicketValidation,
): OfflineTicket | undefined {
  if ('qr' in body) {
    const id = ticketIdFromQr(body.qr);
    return saved.list?.tickets.find((t) => t.ticketId === id);
  }
  if ('pin' in body) {
    const pin = normalizePin(body.pin);
    return saved.list?.tickets.find((t) => t.tripId === body.tripId && t.pin === pin);
  }
  return saved.list?.tickets.find(
    (t) => t.bookingCode === validation.bookingCode && t.seatNumber === validation.seatNumber,
  );
}

/**
 * Checks tickets of a line (QR, code and seat, or PIN): online first, and with the list saved on
 * the phone when there is no signal or no answer in 8 seconds (ADR-049, ADR-052).
 */
export function useTicketCheck(organizationId: string) {
  const { api } = useAuth();
  const { t, locale } = useT();
  const [result, setResult] = useState<TicketValidation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // State updates are asynchronous: guard every entry point, including rapid manual button taps.
  const validating = useRef(false);
  const [offline, setOffline] = useState(false);
  const saved = useOfflineTickets(organizationId);
  useOfflineSync(api, organizationId);
  const listAt = saved.list ? networkClock(saved.list.generatedAt) : null;

  /** Without signal: the list on the phone, and the boarding is sent when the signal is back. */
  const validateOffline = (body: ValidateTicketRequest) => {
    const checked = checkOffline(saved, body, Date.now());
    if (!checked) {
      setResult(null);
      setError(t.scan.offlineNotFound(saved.list ? listAt : null));
      return;
    }
    if (checked.boarding) {
      const boarding = checked.boarding;
      updateOffline(organizationId, (kept) => withBoarding(kept, boarding));
    }
    setOffline(true);
    setResult(checked.validation);
  };

  const validate = async (body: ValidateTicketRequest) => {
    if (validating.current) return;
    validating.current = true;
    setBusy(true);
    setError(null);
    setOffline(false);
    try {
      const validation = await withTimeout(
        api.request<TicketValidation>(`/organizations/${organizationId}/tickets/validate`, {
          method: 'POST',
          body,
        }),
      );
      // Not accepted again on this phone if the signal goes.
      const ticketId = savedTicketOf(saved, body, validation)?.ticketId;
      if (validation.result === 'boarded' && ticketId) {
        updateOffline(organizationId, (kept) =>
          withOnlineBoarding(kept, ticketId, validation.boardedAt ?? new Date().toISOString()),
        );
      }
      setResult(validation);
    } catch (e) {
      if (noSignal(e)) {
        validateOffline(body);
      } else {
        setResult(null);
        setError(
          e instanceof ApiError
            ? ticketErrorMessage(e.status, userMessage(e), locale)
            : userMessage(e),
        );
      }
    } finally {
      validating.current = false;
      setBusy(false);
    }
  };

  const reset = () => {
    setResult(null);
    setError(null);
    setOffline(false);
  };

  return { validate, reset, result, error, busy, offline, saved, listAt };
}
