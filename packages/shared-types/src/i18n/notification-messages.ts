import type { RoadReportCategory } from '../api/road-reports.js';
import type { VehicleDocumentKind } from '../api/fleet.js';
import type { RefundTier } from '../api/settlements.js';
import { formatHoursBefore } from '../api/settlements.js';
import type { RenewableDocumentKind } from '../api/onboarding.js';
import { DEFAULT_LOCALE, type Locale } from './locales.js';

/**
 * Texts of push notifications and e-mails sent by the API. Spanish is the source; the others must
 * match its keys. Amounts and dates come already formatted for the recipient's language.
 */

/** A push notification (`title` + `body`) or an e-mail (`title` is the subject). */
export interface NotificationText {
  title: string;
  body: string;
}

export interface NotificationMessages {
  otp: (code: string, minutes: number) => NotificationText;
  /** The code to choose a new password. */
  passwordReset: (code: string, minutes: number) => NotificationText;
  /** Someone signed in from a device this account had not used (`when`: «12/03 a las 09:41»). */
  newDeviceSignIn: (device: string, when: string) => NotificationText;
  paymentConfirmed: (bookingCode: string, route: string, departs: string) => NotificationText;
  bookingCancelled: (bookingCode: string, refund: string | null) => NotificationText;
  refundSent: (bookingCode: string, amount: string, reference: string) => NotificationText;
  /** The transport company answered a passenger's report; open the booking to read it. */
  problemReportAnswered: (bookingCode: string) => NotificationText;
  /** A passenger reported a problem on a trip of the company, or support reminds it of one still open. */
  problemReportReceived: (
    bookingCode: string,
    variant: 'new' | 'reminder' | 'followup',
  ) => NotificationText;
  /** VTP support answered a request; open it in the help center to read and reply. */
  supportReplied: (code: string, subject: string) => NotificationText;
  /** To the support team: a person opened a request, or wrote again to one nobody was on. */
  supportRequestReceived: (code: string, subject: string, again: boolean) => NotificationText;
  /** News from the help center; `title` is the news title in the person's language. */
  helpNews: (title: string) => NotificationText;
  /** A tourism booking was paid and confirmed; `what` is the offer and seats. */
  tourismConfirmed: (code: string, what: string) => NotificationText;
  tourismPaymentRejected: (code: string, reason: string) => NotificationText;
  /** `detail`: what was cancelled and any refund, already worded. */
  tourismCancelled: (code: string, detail: string) => NotificationText;
  tourismReviewReply: (offer: string, reply: string) => NotificationText;
  departureReleased: (route: string, when: string, passengers: number) => NotificationText;
  tripReminder: (route: string, departs: string, from: string) => NotificationText;
  /** A "sale cuando se llena" departure reached its minimum (ADR-132). */
  tripFilled: (route: string, departs: string) => NotificationText;
  /** The company announces the departure leaves late, or on time again (ADR-142). */
  tripDelayed: (
    route: string,
    departs: string,
    minutes: number,
    reason: string | null,
  ) => NotificationText;
  /** A driver's maintenance item is due `when` (a date or a kilometre reading) or already is (ADR-075). */
  maintenanceDue: (name: string, overdue: boolean, when: string) => NotificationText;
  /** A vehicle of the company stopped running: broken down or in maintenance (ADR-150). */
  vehicleUnavailable: (plate: string, breakdown: boolean, note: string) => NotificationText;
  /**
   * The first leg of a journey with a change is late and the passenger may miss the next one
   * (ADR-201); `alternative` is when the next other departure leaves, if there is one.
   */
  connectionAtRisk: (
    firstRoute: string,
    arrival: string,
    nextRoute: string,
    departs: string,
    alternative: string | null,
  ) => NotificationText;
  /** Weekly note to who runs the company: routes that lost money on shared costs (ADR-200). */
  profitabilityWeekly: (routes: string[]) => NotificationText;
  /**
   * A driver shared a cost that matches one the company wrote for the same vehicle (ADR-336);
   * `linked` says the system already linked them because they were identical.
   */
  expenseDuplicateFound: (plate: string, linked: boolean) => NotificationText;
  /** Weekly reminder: costs that may be counted twice, with the plates of the vehicles. */
  expenseDuplicatesWeekly: (plates: string[]) => NotificationText;
  /**
   * Weekly note to who runs the money (ADR-339): vehicles whose driver owes the company
   * (`owed` is «US$ 20,00» style text per vehicle).
   */
  driverBalanceOwed: (items: { plate: string; owed: string }[]) => NotificationText;
  /** Monday note to platform staff: figure goals that are behind and milestones past their date. */
  goalsWeekly: (behind: string[], overdue: string[]) => NotificationText;
  /**
   * An independent driver moved to another level (ADR-308). `held` says why they went down to the
   * lowest level (payments, documents or a suspension), `benefits` is what the new level gives.
   */
  /** To finance: a driver asked for an advance (ADR-311). */
  advanceRequested: (driver: string, amount: string) => NotificationText;
  /**
   * To the driver: what happened to their advance (ADR-311). `detail` is the rejection reason, or
   * the reference of the transfer for `sent`.
   */
  advanceUpdated: (
    step: 'approved' | 'rejected' | 'sent' | 'repaid' | 'payment_confirmed' | 'payment_rejected',
    amount: string,
    detail: string | null,
  ) => NotificationText;
  /** To the driver: what VTP decided about the locality they proposed (ADR-320). */
  stopProposalDecided: (
    step: 'approved' | 'merged' | 'rejected',
    name: string,
    detail: string | null,
  ) => NotificationText;
  driverLevelChanged: (
    level: string,
    up: boolean,
    held: 'suspended' | 'late' | 'documents' | null,
    benefits: string | null,
  ) => NotificationText;
  /** The driver gave the ride back: it is open again for another one. */
  taxiDriverReleased: () => NotificationText;
  /** The driver waited and the passenger did not show up; `fee` is owed on the next ride, if any. */
  taxiNoShow: (fee: string | null) => NotificationText;
  /** Nobody took the request before it ran out (ADR-164). */
  taxiExpired: () => NotificationText;
  /** Still nobody after a few minutes: other departures of the stretch exist (ADR-320). */
  taxiNoDriver: () => NotificationText;
  /** A driver announced a departure on the stretch of an open request (ADR-323). */
  taxiDriverAnnounced: (time: string) => NotificationText;
  /** E-mail with a paid booking's summary and the link to see its tickets (ADR-168). */
  bookingTicketEmail: (route: string, when: string, code: string, link: string) => NotificationText;
  /** The driver picked the passenger up: the ride started (ADR-164). */
  taxiPickedUp: () => NotificationText;
  /** The passenger cancelled a ride this driver had taken (ADR-164). */
  taxiCancelledByPassenger: () => NotificationText;
  /** The line says the route is not running (fuel, road, rain), ADR-058. */
  serviceSuspended: (route: string, reason: string) => NotificationText;
  /** A route the passenger was waiting for runs again (waitlist, ADR-131). */
  serviceResumed: (route: string) => NotificationText;
  /** A departure appeared on a day that had none, for a search the passenger asked to follow (ADR-177). */
  departureAvailable: (from: string, to: string, date: string) => NotificationText;
  /** The company moved the booking to another departure, e.g. a backup car (ADR-055). */
  bookingMoved: (
    code: string,
    route: string,
    departs: string,
    plate: string | null,
  ) => NotificationText;
  /** The driver reached the passenger's stop and waits a few minutes (ADR-052). */
  driverAtStop: (stop: string, minutes: number, plate: string | null) => NotificationText;
  /** The driver marked the departure: passengers with a paid booking know the car is on its way. */
  tripDeparted: (route: string, plate: string | null) => NotificationText;
  /** The driver marked the passenger's destination stop as reached. */
  tripArrived: (route: string, stop: string) => NotificationText;
  tripAssigned: (route: string, departs: string, plate: string | null) => NotificationText;
  taxiAccepted: (plate: string, fare: string) => NotificationText;
  /** The driver finished the ride: thanks and a nudge to rate it. */
  taxiCompleted: () => NotificationText;
  taxiRequested: (terminal: string, passengers: number) => NotificationText;
  /** To the owners of an organization the platform approved, rejected or suspended. */
  organizationReviewed: (
    organization: string,
    decision: 'approve' | 'reject' | 'suspend',
    notes: string | null,
  ) => NotificationText;
  /** To the applicant, about their verification (KYC). */
  applicationReviewed: (
    status: 'approved' | 'rejected' | 'changes_requested',
    notes: string | null,
  ) => NotificationText;
  /** To an approved applicant, when the organization they chose takes them or not. */
  applicationDecided: (organization: string, accepted: boolean) => NotificationText;
  /** To who runs the other organization when a line↔terminal link changes (ADR-091). */
  terminalLinkChanged: (
    event: 'requested' | 'accepted' | 'declined' | 'withdrawn' | 'ended',
    organization: string,
  ) => NotificationText;
  /** To the invited e-mail (or the person who already has it verified). */
  invitationReceived: (organization: string) => NotificationText;
  /** (manual payments) Staff did not find the money the payer reported. */
  paymentRejected: (bookingCode: string, reason: string) => NotificationText;
  /** A trip pack was paid: its trips, its stretch and until when it lasts. */
  tripPackActivated: (
    code: string,
    trips: number,
    stretch: string,
    expires: string,
  ) => NotificationText;
  tripPackPaymentRejected: (code: string, reason: string) => NotificationText;
  /** A pack with trips left expires soon (`TRIP_PACK_EXPIRY_NOTICE_DAYS`); unused trips are lost. */
  tripPackExpiring: (code: string, remaining: number, expires: string) => NotificationText;
  /** Support extended the pack's validity once, for a justified reason (ADR-330). */
  tripPackExtended: (code: string, days: number, expires: string) => NotificationText;
  referralReward: (days: number) => NotificationText;
  /** A moderator verified a road report on the route of the passenger's upcoming trip (ADR-130). */
  roadReportVerified: (
    category: RoadReportCategory,
    place: string,
    route: string,
  ) => NotificationText;
  /** The operator cancelled the departure; `refund` is the formatted amount, or null if unpaid. */
  departureCancelled: (
    bookingCode: string,
    route: string,
    departs: string,
    reason: string,
    refund: string | null,
  ) => NotificationText;
  /** To a line's owners and admins: someone on the team cancelled a departure with bookings. */
  departureCancelledStaff: (
    route: string,
    departs: string,
    bookings: number,
    refunds: number,
    reason: string,
  ) => NotificationText;
  /** A driver's document expires on `date` (or already did): renew it (ADR-042). */
  documentExpiring: (
    kind: RenewableDocumentKind,
    date: string,
    expired: boolean,
  ) => NotificationText;
  /** To a line's managers: a paper of one of their vehicles expires on `date` (or did). */
  vehicleDocumentExpiring: (
    plate: string,
    kind: VehicleDocumentKind,
    date: string,
    expired: boolean,
  ) => NotificationText;
  /** To the organization's managers: the transport permit on file expires or expired (ADR-204). */
  transportPermitExpiring: (date: string, expired: boolean) => NotificationText;
  /** Platform staff accepted or rejected a renewed document. */
  documentRenewalReviewed: (
    kind: RenewableDocumentKind,
    accepted: boolean,
    reason: string | null,
  ) => NotificationText;
  /** To the platform team: someone pressed the emergency button in a ride (ADR-043). */
  safetyAlert: (
    reporter: 'passenger' | 'driver' | 'automatic',
    plate: string,
    route: string,
  ) => NotificationText;
  /** To all platform staff: nobody took an emergency alert for `minutes` minutes (ADR-285). */
  safetyEscalation: (minutes: number, plate: string, route: string) => NotificationText;
  /** "¿Todo bien?": the ride has run long (ADR-230). */
  rideCheckin: () => NotificationText;
  /** Driver quality (ADR-044): to the driver, their average is low, or they were suspended. */
  driverRatingLow: (average: string, suspended: boolean) => NotificationText;
  /** To the driver: the platform lifted their suspension. */
  driverSuspensionLifted: (notes: string) => NotificationText;
  /** To a line's owners: one of their drivers has a low average. */
  lineDriverRatingLow: (driver: string, average: string) => NotificationText;
  /** To independent drivers (ADR-045): the commission changes to `rate` from `from`. */
  commissionChanged: (rate: string, from: string) => NotificationText;
  /** To an operator's owners (ADR-069): its commission changes to `rate` (null: the platform's) from `from`. */
  commissionScheduled: (rate: string | null, from: string) => NotificationText;
  /** To an operator's owners: its refund tiers change from `from` (null tiers: the platform's). */
  refundsScheduled: (
    tiers: RefundTier[] | null,
    from: string,
    suburban: boolean,
  ) => NotificationText;
  /** To the same people: the scheduled change was cancelled. */
  settingScheduleCancelled: (what: 'commission' | 'refunds') => NotificationText;
  /** To a driver: the platform transferred `amount` to their account. */
  payoutSent: (amount: string, reference: string) => NotificationText;
  /** To a driver: the account where they get paid was changed (a security notice, ADR-207). */
  payoutAccountChanged: (hoursOnHold: number) => NotificationText;
  /** To finance: the daily reconciliation found differences (ADR-213); one line per difference. */
  reconciliationMismatch: (lines: string[]) => NotificationText;
  /** To finance and owners: someone changed where passengers pay or a hand-set exchange rate (ADR-215). */
  moneySettingChanged: (what: string, by: string) => NotificationText;
  /** To finance (ADR-046): a driver reported paying their commission debt. */
  debtPaymentReported: (driver: string, amount: string) => NotificationText;
  /** To the driver: finance confirmed or rejected their reported payment. */
  debtPaymentReviewed: (
    amount: string,
    confirmed: boolean,
    reason: string | null,
  ) => NotificationText;
  /** Appended to every e-mail. */
  footer: string;
}

const DOCUMENT_NAMES: Record<
  Locale,
  Record<RenewableDocumentKind | VehicleDocumentKind, string>
> = {
  es: {
    driver_license: 'licencia de conducir',
    medical_certificate: 'certificado médico',
    liability_insurance: 'póliza RCV',
    registration: 'certificado de circulación',
    insurance: 'póliza de seguro (RCV)',
    transport_permit: 'permiso de transporte',
    boat_registration: 'matrícula de la embarcación',
    boat_navigability: 'certificado de navegabilidad',
  },
  en: {
    driver_license: 'driving licence',
    medical_certificate: 'medical certificate',
    liability_insurance: 'liability insurance (RCV)',
    registration: 'vehicle registration',
    insurance: 'insurance policy (RCV)',
    transport_permit: 'transport permit',
    boat_registration: 'boat registration',
    boat_navigability: 'navigability certificate',
  },
  'pt-BR': {
    driver_license: 'carteira de motorista',
    medical_certificate: 'atestado médico',
    liability_insurance: 'seguro de responsabilidade civil (RCV)',
    registration: 'documento do veículo',
    insurance: 'apólice de seguro (RCV)',
    transport_permit: 'licença de transporte',
    boat_registration: 'matrícula da embarcação',
    boat_navigability: 'certificado de navegabilidade',
  },
};

const es: NotificationMessages = {
  otp: (code, minutes) => ({
    title: `Tu código de VTP: ${code}`,
    body: `Tu código para entrar en VTP es ${code}. Vence en ${minutes} minutos. Si no lo pediste, ignora este correo; nadie de VTP te lo pedirá nunca.`,
  }),
  passwordReset: (code, minutes) => ({
    title: `Código para cambiar tu contraseña de VTP: ${code}`,
    body: `Usa el código ${code} para elegir una contraseña nueva. Vence en ${minutes} minutos. Si no lo pediste, ignora este correo: tu contraseña no cambia.`,
  }),
  newDeviceSignIn: (device, when) => ({
    title: 'Nuevo inicio de sesión en tu cuenta de VTP',
    body: `El ${when} (hora de Venezuela) entraron a tu cuenta desde ${device}. Si fuiste tú, no tienes que hacer nada. Si no fuiste tú, entra a Mi cuenta, cierra las demás sesiones y cambia tu contraseña.`,
  }),
  paymentConfirmed: (code, route, departs) => ({
    title: 'Pago confirmado',
    body: `Tu reserva ${code} (${route}, ${departs}) está pagada. Muestra el código QR de cada pasajero al abordar.`,
  }),
  bookingCancelled: (code, refund) => ({
    title: 'Reserva cancelada',
    body: refund
      ? `Cancelaste la reserva ${code}. Te devolveremos ${refund} por el mismo medio con el que pagaste.`
      : `Cancelaste la reserva ${code}. Según la política de cancelación no corresponde reembolso.`,
  }),
  refundSent: (code, amount, reference) => ({
    title: 'Te devolvimos tu dinero',
    body: `Te devolvimos ${amount} de la reserva ${code}. Referencia de la devolución: ${reference}.`,
  }),
  departureReleased: (route, when, passengers) => ({
    title: `Salida devuelta con pasajeros: ${route}`,
    body: `Un conductor devolvió la salida del ${when}, que tiene ${passengers} ${passengers === 1 ? 'pasajero' : 'pasajeros'} con reserva. Asígnale otro conductor y vehículo cuanto antes.`,
  }),
  tourismConfirmed: (code, what) => ({
    title: 'Reserva de turismo confirmada',
    body: `Tu reserva ${code} (${what}) está confirmada. Tu comprobante está en Mis reservas de turismo.`,
  }),
  tourismCancelled: (code, detail) => ({
    title: 'Reserva de turismo cancelada',
    body: `Tu reserva ${code}: ${detail}`,
  }),
  tourismReviewReply: (offer, reply) => ({
    title: 'Respondieron tu opinión',
    body: `Sobre ${offer}: «${reply}»`,
  }),
  tourismPaymentRejected: (code, reason) => ({
    title: 'No encontramos tu pago de la reserva',
    body: `No encontramos tu pago: ${reason}. Puedes intentarlo de nuevo.`,
  }),
  helpNews: (title) => ({
    title: 'Novedad en VTP',
    body: `${title}. Entra en Ayuda para leerla.`,
  }),
  supportReplied: (code, subject) => ({
    title: 'Soporte respondió tu solicitud',
    body: `Respondimos tu solicitud ${code} («${subject}»). Entra en Ayuda y soporte para leer la respuesta y contestar.`,
  }),
  supportRequestReceived: (code, subject, again) => ({
    title: again ? 'Una persona volvió a escribir a soporte' : 'Nueva solicitud de soporte',
    body: `${again ? 'Escribió de nuevo en' : 'Llegó'} la solicitud ${code} («${subject}»). Entra en Solicitudes de soporte para atenderla.`,
  }),
  problemReportAnswered: (code) => ({
    title: 'Te respondieron tu reporte',
    body: `La empresa respondió tu reporte de la reserva ${code}. Entra en Mi Reserva para leer la respuesta.`,
  }),
  problemReportReceived: (code, variant) => ({
    title:
      variant === 'reminder'
        ? 'Incidencia sin responder'
        : variant === 'followup'
          ? 'El pasajero te contestó'
          : 'Un pasajero reportó un problema',
    body:
      variant === 'reminder'
        ? `Soporte VTP te recuerda que la incidencia de la reserva ${code} sigue sin respuesta. Entra en Incidencias para responderle al pasajero.`
        : variant === 'followup'
          ? `El pasajero de la reserva ${code} contestó tu respuesta y la incidencia volvió a quedar pendiente. Entra en Incidencias para leerla.`
          : `Un pasajero reportó un problema en su viaje (reserva ${code}). Entra en Incidencias para leerlo y responder.`,
  }),
  taxiDriverReleased: () => ({
    title: 'Tu conductor no pudo hacer el viaje',
    body: 'Tu solicitud sigue abierta y otro conductor la puede tomar. No tienes que hacer nada ni pagas nada.',
  }),
  taxiNoShow: (fee) => ({
    title: 'Se canceló tu viaje: no te encontró',
    body: fee
      ? `El conductor te esperó y no llegaste. Pagarás una tasa de ${fee} en tu próximo viaje de taxi o moto.`
      : 'El conductor te esperó y no llegaste, así que se canceló el viaje.',
  }),
  bookingTicketEmail: (route, when, code, link) => ({
    title: `Tus boletos VTP: ${route}`,
    body: `Tu reserva ${code} está confirmada.\n\nViaje: ${route}\nSalida: ${when}\n\nVe tus boletos (código QR) aquí, con el número de documento de cualquier pasajero:\n${link}\n\nMuestra el QR al abordar y guarda este correo.`,
  }),
  taxiExpired: () => ({
    title: 'Nadie tomó tu solicitud',
    body: 'Ningún conductor la tomó a tiempo. Mira las próximas salidas de bus o por puesto del mismo tramo, o pide otro taxi o moto cuando quieras.',
  }),
  taxiDriverAnnounced: (time) => ({
    title: 'Un conductor saldrá en tu tramo',
    body: `Un conductor anunció que sale a las ${time}. Tu solicitud sigue abierta: puede aceptarla.`,
  }),
  taxiNoDriver: () => ({
    title: 'Todavía nadie toma tu solicitud',
    body: 'Sigue abierta unos minutos más. Mientras, mira las próximas salidas de bus o por puesto del mismo tramo.',
  }),
  taxiPickedUp: () => ({
    title: 'Tu viaje empezó',
    body: 'El conductor te recogió. ¡Buen viaje!',
  }),
  taxiCancelledByPassenger: () => ({
    title: 'El pasajero canceló el viaje',
    body: 'El pasajero canceló el viaje que habías tomado. Ya no tienes que ir.',
  }),
  connectionAtRisk: (firstRoute, arrival, nextRoute, departs, alternative) => ({
    title: 'Tu conexión puede fallar',
    body: `${firstRoute} llegaría ${arrival} y tu salida de ${nextRoute} es ${departs}: puede que no alcances.${alternative ? ` Hay otra salida ${alternative}.` : ''} Mira las opciones en tu reserva.`,
  }),
  profitabilityWeekly: (routes) => ({
    title: 'Rutas que perdieron dinero esta semana',
    body: `Con los costos que tus conductores compartieron, ${routes.length === 1 ? 'esta ruta dio pérdida' : 'estas rutas dieron pérdida'}: ${routes.join(', ')}. Mira el detalle en Rentabilidad por salida.`,
  }),
  expenseDuplicateFound: (plate, linked) => ({
    title: `${plate}: un gasto puede estar repetido`,
    body: linked
      ? `Un conductor compartió un gasto idéntico a uno que anotaste para ${plate}. Los enlazamos para contarlo una sola vez; revísalo en la ficha del vehículo.`
      : `Un conductor compartió un gasto parecido a uno que anotaste para ${plate}. Si es el mismo dinero, enlázalo en la ficha del vehículo para no contarlo dos veces.`,
  }),
  advanceRequested: (driver, amount) => ({
    title: 'Adelanto por revisar',
    body: `${driver} pidió un adelanto de ${amount}. Revísalo en Adelantos.`,
  }),
  advanceUpdated: (step, amount, detail) => ({
    title: 'Tu adelanto',
    body: {
      approved: `Aprobamos tu adelanto de ${amount}. En breve te lo transferimos.`,
      rejected: `No aprobamos tu adelanto de ${amount}.${detail ? ` Motivo: ${detail}` : ''}`,
      sent: `Te transferimos ${amount} de adelanto. Referencia: ${detail ?? '—'}. Lo devuelves con una parte de tus pagos semanales.`,
      repaid: `Terminaste de devolver tu adelanto de ${amount}. ¡Gracias!`,
      payment_confirmed: `Confirmamos tu pago de ${amount} del adelanto.`,
      payment_rejected: `No pudimos confirmar tu pago de ${amount} del adelanto.${detail ? ` Motivo: ${detail}` : ''}`,
    }[step],
  }),
  stopProposalDecided: (step, name, detail) => ({
    title: 'Respondimos tu localidad',
    body: {
      approved: `Aprobamos «${name}»: ya está en VTP y puedes usarla.`,
      merged: `«${name}» ya existía${detail ? ` como ${detail}` : ''}: úsala desde la lista.`,
      rejected: `No pudimos agregar «${name}».${detail ? ` Motivo: ${detail}` : ''}`,
    }[step],
  }),
  driverLevelChanged: (level, up, held, benefits) => ({
    title: up ? `Subiste al nivel ${level}` : `Ahora estás en el nivel ${level}`,
    body: [
      up ? '¡Felicidades! Lo lograste con tus viajes y tus calificaciones.' : '',
      !up && held === 'late'
        ? 'Tienes un pago atrasado a la plataforma: ponte al día para recuperar tu nivel.'
        : '',
      !up && held === 'documents'
        ? 'Tienes un documento vencido (licencia o certificado médico): renuévalo para recuperar tu nivel.'
        : '',
      !up && held === 'suspended'
        ? 'Tu cuenta está suspendida por calificaciones: tu nivel vuelve cuando se levante.'
        : '',
      !up && !held ? 'Tus números ya no alcanzan el nivel anterior.' : '',
      benefits ? `En este nivel: ${benefits}` : '',
      'Mira lo que falta para el siguiente en la app.',
    ]
      .filter(Boolean)
      .join(' '),
  }),
  goalsWeekly: (behind, overdue) => ({
    title: 'Metas de la plataforma por revisar',
    body: [
      behind.length ? `Van atrasadas: ${behind.join(', ')}.` : '',
      overdue.length ? `Hitos vencidos: ${overdue.join(', ')}.` : '',
      'Míralas en Administración, Metas.',
    ]
      .filter(Boolean)
      .join(' '),
  }),
  driverBalanceOwed: (items) => ({
    title: 'Conductores con saldo en contra',
    body: `${items.map((i) => `${i.plate}: ${i.owed}`).join(' · ')}. Es lo que el conductor debe tras el reparto y los vales; salda cuentas en el cierre del día cuando se pongan al día.`,
  }),
  expenseDuplicatesWeekly: (plates) => ({
    title: 'Gastos que pueden estar contados dos veces',
    body: `${plates.length === 1 ? 'Esta unidad tiene' : 'Estas unidades tienen'} gastos de la empresa parecidos a los que compartieron los conductores: ${plates.join(', ')}. Enlázalos o márcalos como distintos en la ficha del vehículo.`,
  }),
  vehicleUnavailable: (plate, breakdown, note) => ({
    title: breakdown ? `${plate}: unidad averiada` : `${plate}: en mantenimiento`,
    body: `${note}. No se podrá asignar a salidas hasta que la marquen disponible.`,
  }),
  maintenanceDue: (name, overdue, when) =>
    overdue
      ? {
          title: `${name}: ya toca`,
          body: `${name} se pasó (${when}). Hazlo pronto: un carro parado no gana.`,
        }
      : {
          title: `${name}: ya casi`,
          body: `${name} toca ${when}. Anótalo como hecho en la app cuando lo hagas.`,
        },
  serviceSuspended: (route, reason) => ({
    title: 'Sin servicio por ahora',
    body: `${route}: ${reason}. Revisa tu reserva antes de ir a la parada.`,
  }),
  serviceResumed: (route) => ({
    title: 'Volvió el servicio',
    body: `${route} ya está operando otra vez. Busca tu salida y reserva.`,
  }),
  departureAvailable: (from, to, date) => ({
    title: 'Ya hay salidas',
    body: `Hay salidas de ${from} a ${to} el ${date}. Entra a buscarlas y reserva tu puesto.`,
  }),
  bookingMoved: (code, route, departs, plate) => ({
    title: 'Cambio de carro',
    body: `Tu reserva ${code} (${route}) pasó a la salida de ${departs}${plate ? `, placa ${plate}` : ''}. Tu boleto sigue valiendo; no pagas nada más.`,
  }),
  driverAtStop: (stop, minutes, plate) => ({
    title: 'Tu carro llegó',
    body: `Te espera en ${stop}${plate ? ` (placa ${plate})` : ''} por ${minutes} minutos. Ten listo tu QR o tu PIN.`,
  }),
  tripDelayed: (route, departs, minutes, reason) => ({
    title: minutes > 0 ? 'Tu salida sale con retraso' : 'Tu salida vuelve a su hora',
    body:
      minutes > 0
        ? `${route}: sale ${minutes} min más tarde (original ${departs})${reason ? ` (motivo: ${reason})` : ''}.`
        : `${route}: sale a su hora, ${departs}.`,
  }),
  tripFilled: (route, departs) => ({
    title: 'Ya se llenó tu salida',
    body: `${route}: ya hay pasajeros suficientes, sale ${departs}. Llega con tiempo.`,
  }),
  tripReminder: (route, departs, from) => ({
    title: 'Tu viaje es hoy',
    body: `${route}: sales ${departs} desde ${from}. Llega con tiempo y ten listo tu código QR.`,
  }),
  tripDeparted: (route, plate) => ({
    title: 'Tu viaje ya salió',
    body: `${route}${plate ? ` · unidad ${plate}` : ''} salió del origen. Si vas a subir en una parada, ve yendo.`,
  }),
  tripArrived: (route, stop) => ({
    title: 'Llegaste a tu destino',
    body: `${route}: el conductor registró la llegada a ${stop}.`,
  }),
  tripAssigned: (route, departs, plate) => ({
    title: 'Te asignaron un viaje',
    body: `${route}, ${departs}${plate ? ` · unidad ${plate}` : ''}. Revisa la lista de pasajeros en la app.`,
  }),
  taxiAccepted: (plate, fare) => ({
    title: 'Tu taxi va en camino',
    body: `Un taxi aceptó tu solicitud: placa ${plate}, tarifa ${fare}. Págale al conductor.`,
  }),
  taxiCompleted: () => ({
    title: 'Llegaste',
    body: '¿Cómo te fue en el viaje? Califica a tu conductor.',
  }),
  taxiRequested: (terminal, passengers) => ({
    title: 'Nueva solicitud de taxi',
    body: `${terminal}: ${passengers} ${passengers === 1 ? 'pasajero' : 'pasajeros'}. La primera línea que la tome se la lleva.`,
  }),
  organizationReviewed: (organization, decision, notes) =>
    decision === 'approve'
      ? {
          title: 'Tu empresa fue aprobada',
          body: `${organization} ya está activa en VTP. Entra en el portal para cargar sus rutas, horarios y equipo.`,
        }
      : {
          title: decision === 'reject' ? 'Tu empresa no fue aprobada' : 'Tu empresa fue suspendida',
          body: `${organization}: ${notes ?? ''} Si tienes dudas, responde a soporte de VTP.`.trim(),
        },
  applicationReviewed: (status, notes) =>
    status === 'approved'
      ? {
          title: 'Verificamos tu identidad',
          body: 'Tu solicitud fue aprobada. Ahora la empresa que elegiste decide si te suma a su equipo.',
        }
      : status === 'changes_requested'
        ? {
            title: 'Tu solicitud necesita cambios',
            body: `${notes ?? ''} Corrígela en la app VTP Transporte y envíala de nuevo.`.trim(),
          }
        : {
            title: 'Tu solicitud no fue aprobada',
            body: notes ?? 'Revisa el detalle en la app VTP Transporte.',
          },
  applicationDecided: (organization, accepted) =>
    accepted
      ? {
          title: 'Ya eres parte del equipo',
          body: `${organization} te sumó a su equipo. Entra en la app VTP Transporte para ver tus viajes.`,
        }
      : {
          title: 'La empresa no te sumó',
          body: `${organization} no aceptó tu solicitud esta vez.`,
        },
  terminalLinkChanged: (event, organization) => {
    const texts = {
      requested: {
        title: `${organization} pide vincularse a tu terminal`,
        body: `${organization} quiere operar en tu terminal y que puedas leer los QR de su personal y sus vehículos. Entra al portal, pestaña Terminales, para aceptar o rechazar.`,
      },
      accepted: {
        title: `${organization} aceptó tu solicitud`,
        body: `${organization} aceptó vincularse con tu línea: ya puede leer los QR de tu personal y tus vehículos.`,
      },
      declined: {
        title: `${organization} no aceptó tu solicitud`,
        body: `${organization} rechazó el vínculo con tu línea. Puedes escribirles y volver a pedirlo.`,
      },
      withdrawn: {
        title: `${organization} retiró su solicitud`,
        body: `${organization} canceló su solicitud de vínculo con tu terminal.`,
      },
      ended: {
        title: `${organization} terminó el vínculo`,
        body: `El vínculo con ${organization} terminó: ya no se pueden leer los QR de la otra organización.`,
      },
    };
    return texts[event];
  },
  invitationReceived: (organization) => ({
    title: `${organization} te invitó a VTP`,
    body: `${organization} te invitó a su equipo. Entra en VTP con este correo o teléfono para aceptar la invitación; vence en 7 días.`,
  }),
  departureCancelledStaff: (route, departs, bookings, refunds, reason) => ({
    title: 'Se canceló una salida',
    body: `${route}, ${departs}: ${reason} Afecta ${bookings} ${bookings === 1 ? 'reserva' : 'reservas'}${refunds ? ` y ${refunds} ${refunds === 1 ? 'devolución' : 'devoluciones'} por hacer` : ''}. Si no fuiste tú, revisa a tu equipo.`,
  }),
  departureCancelled: (code, route, departs, reason, refund) => ({
    title: 'La empresa canceló tu viaje',
    body: `${route}, ${departs} (reserva ${code}): ${reason} ${refund ? `Te devolveremos ${refund} completo por el mismo medio con el que pagaste.` : 'Tus puestos se liberaron.'}`,
  }),
  paymentRejected: (code, reason) => ({
    title: 'No encontramos tu pago',
    body: `Reserva ${code}: ${reason} Revisa los datos y vuelve a intentarlo desde la app.`,
  }),
  roadReportVerified: (category, place, route) => {
    const labels: Record<RoadReportCategory, string> = {
      bad_road: 'Carretera deteriorada',
      blocked_road: 'Carretera intransitable',
      bridge_damaged: 'Puente dañado o cerrado',
      vehicle_broken: 'Unidad averiada',
      no_fuel: 'Falta de combustible',
      delay: 'Retrasos',
      service_suspended: 'Salidas suspendidas',
      irregular_fare: 'Tarifa irregular',
      incomplete_route: 'Recorrido incompleto',
      security: 'Problema de seguridad',
      accessibility: 'Problema de accesibilidad',
      water_low: 'Río: poca agua',
      water_rough: 'Río: oleaje fuerte',
      river_debris: 'Río: troncos o escombros',
      dock_closed: 'Embarcadero cerrado',
    };
    return {
      title: 'Aviso en tu ruta',
      body: `${labels[category]} en ${place}. Tu viaje (${route}) puede verse afectado: revisa el estado antes de salir.`,
    };
  },
  referralReward: (days) => ({
    title: 'Tu invitación funcionó',
    body: `Un amigo que invitaste pagó su primer viaje. Tu próxima reserva va sin cargo por servicio: úsala en los próximos ${days} días.`,
  }),
  tripPackExpiring: (code, remaining, expires) => ({
    title: 'Tu paquete está por vencer',
    body: `A tu paquete ${code} le quedan ${remaining} ${remaining === 1 ? 'viaje' : 'viajes'} y vence el ${expires}. Los viajes sin usar se pierden: resérvalos en la app.`,
  }),
  tripPackExtended: (code, days, expires) => ({
    title: 'Ampliamos la vigencia de tu paquete',
    body: `Tu paquete ${code} ahora vence el ${expires} (${days} días más). Es una sola ampliación: aprovecha los viajes que te quedan.`,
  }),
  tripPackActivated: (code, trips, stretch, expires) => ({
    title: 'Paquete activado',
    body: `Tu paquete ${code} (${trips} viajes, ${stretch}) está pagado y vence el ${expires}. Úsalo al reservar en la app.`,
  }),
  tripPackPaymentRejected: (code, reason) => ({
    title: 'No encontramos tu pago',
    body: `Paquete ${code}: ${reason} Revisa los datos y vuelve a intentarlo desde la app.`,
  }),
  documentExpiring: (kind, date, expired) => {
    const name = DOCUMENT_NAMES.es[kind];
    return expired
      ? {
          title: `Tu ${name} venció`,
          body: `Tu ${name} venció el ${date}. Sube la copia vigente en Conduce con VTP; ${kind === 'liability_insurance' ? 'hasta que la aprobemos, tu vehículo no puede tomar viajes' : 'hasta que la aprobemos, no puedes conectarte'}.`,
        }
      : {
          title: `Tu ${name} vence pronto`,
          body: `Tu ${name} vence el ${date}. Sube la copia nueva en Conduce con VTP antes de esa fecha para seguir recibiendo viajes.`,
        };
  },
  vehicleDocumentExpiring: (plate, kind, date, expired) => {
    const name = DOCUMENT_NAMES.es[kind];
    return {
      title: expired ? `Venció un documento de ${plate}` : `Vence un documento de ${plate}`,
      body: `Vehículo ${plate}: ${name} ${expired ? 'vencido' : 'por vencer'} (${date}). Actualízalo en el portal, en Flota${kind === 'insurance' ? ': sin póliza vigente el vehículo no toma viajes' : ''}.`,
    };
  },
  transportPermitExpiring: (date, expired) => ({
    title: expired ? 'Venció el permiso de transporte' : 'Vence el permiso de transporte',
    body: `El permiso de transporte de tu organización ${expired ? 'venció' : 'vence'} el ${date}. Sube la copia renovada en el portal, en Documentos de la empresa, para que la plataforma la revise.`,
  }),
  documentRenewalReviewed: (kind, accepted, reason) => {
    const name = DOCUMENT_NAMES.es[kind];
    return accepted
      ? {
          title: 'Documento aprobado',
          body: `Aprobamos la copia nueva de tu ${name}. Ya está al día.`,
        }
      : {
          title: 'Revisa tu documento',
          body: `No pudimos aprobar la copia nueva de tu ${name}: ${reason ?? 'no es válida'}. Sube otra en Conduce con VTP.`,
        };
  },
  safetyAlert: (reporter, plate, route) => ({
    title: '🚨 Emergencia en un viaje',
    body:
      reporter === 'automatic'
        ? `El pasajero del viaje ${plate} (${route}) no respondió a «¿Todo bien?» y el viaje sigue en curso. Llámalo ya y revisa en el portal, en Emergencias.`
        : `${reporter === 'driver' ? 'El conductor' : 'El pasajero'} del viaje ${plate} (${route}) tocó Emergencia. Atiéndelo ya en el portal, en Emergencias.`,
  }),
  safetyEscalation: (minutes, plate, route) => ({
    title: '🚨 Emergencia SIN ATENDER',
    body: `Nadie ha tomado la alerta del viaje ${plate} (${route}) en ${minutes} min. Entra ya al portal, en Emergencias, toma la alerta y llama a quien la envió.`,
  }),
  rideCheckin: () => ({
    title: '¿Todo bien en tu viaje?',
    body: 'Tu viaje lleva más de lo normal. Toca para avisarnos que estás bien; si necesitas ayuda, usa el botón de Emergencia.',
  }),
  driverRatingLow: (average, suspended) =>
    suspended
      ? {
          title: 'Tu cuenta de conductor está suspendida',
          body: `Tu calificación promedio bajó a ${average}. Mientras VTP revisa tu caso no puedes conectarte; te escribiremos para conversarlo.`,
        }
      : {
          title: 'Tu calificación está bajando',
          body: `Tu calificación promedio es ${average}. Cuida la puntualidad, el trato y la conducción: por debajo de 4,0 la cuenta se suspende para revisarla.`,
        },
  driverSuspensionLifted: (notes) => ({
    title: 'Ya puedes volver a conectarte',
    body: `VTP levantó la suspensión de tu cuenta: ${notes} Tu promedio vuelve a contar desde ahora.`,
  }),
  lineDriverRatingLow: (driver, average) => ({
    title: 'Un conductor tiene calificaciones bajas',
    body: `La calificación promedio de ${driver} es ${average}. Revisa sus viajes y comentarios en el portal.`,
  }),
  commissionChanged: (rate, from) => ({
    title: 'Cambia la comisión de VTP',
    body: `Desde el ${from}, la comisión por cada viaje que hagas con VTP será del ${rate} %. Lo ves en Mis cobros.`,
  }),
  commissionScheduled: (rate, from) => ({
    title: 'Cambia la comisión de VTP',
    body: rate
      ? `Desde el ${from}, el cargo por servicio de tus boletos será del ${rate} %. Lo ves en Liquidaciones, con el historial.`
      : `Desde el ${from}, tu cargo por servicio vuelve al valor general de VTP.`,
  }),
  refundsScheduled: (tiers, from, suburban) => ({
    title: 'Cambian los reembolsos',
    body: `Desde el ${from}, ${suburban ? 'en las rutas suburbanas' : 'en las rutas entre ciudades'}, ${
      tiers
        ? `el pasajero recibirá: ${tiers.map((t) => `${t.percent} % si cancela con ${t.hoursBefore === 0 ? 'hasta la salida' : `al menos ${formatHoursBefore(t.hoursBefore)} de anticipación`}`).join('; ')}; después, nada`
        : 'vuelven las reglas generales de VTP'
    }.`,
  }),
  settingScheduleCancelled: (what) => ({
    title: 'Cambio cancelado',
    body: `VTP canceló el cambio programado de ${what === 'commission' ? 'tu comisión' : 'los reembolsos'}: sigue rigiendo lo de hoy.`,
  }),
  payoutAccountChanged: (hoursOnHold) => ({
    title: 'Cambiaron tu cuenta de cobro',
    body: `Se cambió la cuenta donde recibes tus pagos. Por seguridad, el primer pago a esta cuenta espera ${hoursOnHold} horas. Si no fuiste tú, cierra tus sesiones y avisa a soporte.`,
  }),
  reconciliationMismatch: (lines) => ({
    title: 'La conciliación diaria no cuadra',
    body: `${lines.join(' ')} Revísalo en Liquidaciones.`,
  }),
  moneySettingChanged: (what, by) => ({
    title: 'Cambió una configuración de dinero',
    body: `${by} cambió: ${what}. Si no lo esperabas, revisa el historial de cambios y avisa a soporte.`,
  }),
  payoutSent: (amount, reference) => ({
    title: 'Te pagamos',
    body: `Te transferimos ${amount} a tu cuenta de Mis cobros. Referencia: ${reference}.`,
  }),
  debtPaymentReported: (driver, amount) => ({
    title: 'Pago de comisiones por verificar',
    body: `${driver} reportó que pagó ${amount} de comisiones. Verifícalo en Liquidaciones.`,
  }),
  debtPaymentReviewed: (amount, confirmed, reason) =>
    confirmed
      ? {
          title: 'Recibimos tu pago',
          body: `Confirmamos tu pago de ${amount}. Ya está en tu saldo de Mis cobros.`,
        }
      : {
          title: 'No encontramos tu pago',
          body: `No pudimos confirmar tu pago de ${amount}: ${reason ?? 'revisa los datos'}. Repórtalo de nuevo en Mis cobros.`,
        },
  footer: 'VTP · Transporte terrestre en Venezuela. Este es un mensaje automático.',
};

const en: NotificationMessages = {
  otp: (code, minutes) => ({
    title: `Your VTP code: ${code}`,
    body: `Your code to sign in to VTP is ${code}. It expires in ${minutes} minutes. If you did not ask for it, ignore this e-mail; VTP will never ask you for it.`,
  }),
  passwordReset: (code, minutes) => ({
    title: `Code to change your VTP password: ${code}`,
    body: `Use the code ${code} to choose a new password. It expires in ${minutes} minutes. If you did not ask for it, ignore this e-mail: your password does not change.`,
  }),
  newDeviceSignIn: (device, when) => ({
    title: 'New sign-in to your VTP account',
    body: `On ${when} (Venezuela time) your account was signed in from ${device}. If it was you, you need do nothing. If it was not, open My account, sign out the other sessions and change your password.`,
  }),
  paymentConfirmed: (code, route, departs) => ({
    title: 'Payment confirmed',
    body: `Your booking ${code} (${route}, ${departs}) is paid. Show each passenger's QR code when boarding.`,
  }),
  bookingCancelled: (code, refund) => ({
    title: 'Booking cancelled',
    body: refund
      ? `You cancelled booking ${code}. We will refund ${refund} the same way you paid.`
      : `You cancelled booking ${code}. Under the cancellation policy no refund is due.`,
  }),
  refundSent: (code, amount, reference) => ({
    title: 'We refunded your money',
    body: `We refunded ${amount} for booking ${code}. Refund reference: ${reference}.`,
  }),
  departureReleased: (route, when, passengers) => ({
    title: `Departure given back with passengers: ${route}`,
    body: `A driver gave back the ${when} departure, which has ${passengers} ${passengers === 1 ? 'passenger' : 'passengers'} booked. Assign another driver and vehicle as soon as you can.`,
  }),
  tourismConfirmed: (code, what) => ({
    title: 'Tourism booking confirmed',
    body: `Your booking ${code} (${what}) is confirmed. Your voucher is in My tourism bookings.`,
  }),
  tourismCancelled: (code, detail) => ({
    title: 'Tourism booking cancelled',
    body: `Your booking ${code}: ${detail}`,
  }),
  tourismReviewReply: (offer, reply) => ({
    title: 'Someone replied to your review',
    body: `About ${offer}: “${reply}”`,
  }),
  tourismPaymentRejected: (code, reason) => ({
    title: 'We could not find the payment for booking',
    body: `We could not find your payment: ${reason}. You can try again.`,
  }),
  helpNews: (title) => ({
    title: 'News from VTP',
    body: `${title}. Open Help to read it.`,
  }),
  supportReplied: (code, subject) => ({
    title: 'Support answered your request',
    body: `We answered your request ${code} (“${subject}”). Open Help and support to read the reply and answer.`,
  }),
  supportRequestReceived: (code, subject, again) => ({
    title: again ? 'Someone wrote to support again' : 'New support request',
    body: `${again ? 'There is a new message on' : 'A new request arrived:'} ${code} (“${subject}”). Open Support requests to handle it.`,
  }),
  problemReportAnswered: (code) => ({
    title: 'Your report has been answered',
    body: `The company answered your report for booking ${code}. Open My Booking to read the response.`,
  }),
  problemReportReceived: (code, variant) => ({
    title:
      variant === 'reminder'
        ? 'Unanswered passenger report'
        : variant === 'followup'
          ? 'The passenger replied'
          : 'A passenger reported a problem',
    body:
      variant === 'reminder'
        ? `VTP support reminds you that the report on booking ${code} is still unanswered. Open Reports to answer the passenger.`
        : variant === 'followup'
          ? `The passenger on booking ${code} replied to your answer, so the report is pending again. Open Reports to read it.`
          : `A passenger reported a problem on their trip (booking ${code}). Open Reports to read it and answer.`,
  }),
  taxiDriverReleased: () => ({
    title: 'Your driver could not make the ride',
    body: 'Your request is still open and another driver can take it. You do not need to do or pay anything.',
  }),
  taxiNoShow: (fee) => ({
    title: 'Your ride was cancelled: no show',
    body: fee
      ? `The driver waited for you and you did not show up. You will pay a ${fee} fee on your next taxi or motorcycle ride.`
      : 'The driver waited for you and you did not show up, so the ride was cancelled.',
  }),
  bookingTicketEmail: (route, when, code, link) => ({
    title: `Your VTP tickets: ${route}`,
    body: `Your booking ${code} is confirmed.\n\nTrip: ${route}\nDeparture: ${when}\n\nSee your tickets (QR code) here, with the ID number of any passenger:\n${link}\n\nShow the QR when boarding and keep this e-mail.`,
  }),
  taxiExpired: () => ({
    title: 'Nobody took your request',
    body: 'No driver took it in time. See the next bus or shared-car departures on the same stretch, or ask for another taxi or motorcycle whenever you like.',
  }),
  taxiDriverAnnounced: (time) => ({
    title: 'A driver will go on your stretch',
    body: `A driver announced they leave at ${time}. Your request is still open: they may take it.`,
  }),
  taxiNoDriver: () => ({
    title: 'Nobody has taken your request yet',
    body: 'It stays open a few more minutes. Meanwhile, see the next bus or shared-car departures on the same stretch.',
  }),
  taxiPickedUp: () => ({
    title: 'Your ride started',
    body: 'The driver picked you up. Have a good trip!',
  }),
  taxiCancelledByPassenger: () => ({
    title: 'The passenger cancelled the ride',
    body: 'The passenger cancelled the ride you had taken. You no longer need to go.',
  }),
  connectionAtRisk: (firstRoute, arrival, nextRoute, departs, alternative) => ({
    title: 'Your connection may fail',
    body: `${firstRoute} would arrive ${arrival} and your ${nextRoute} departure is ${departs}: you may miss it.${alternative ? ` Another departure leaves ${alternative}.` : ''} See your options in your booking.`,
  }),
  profitabilityWeekly: (routes) => ({
    title: 'Routes that lost money this week',
    body: `With the costs your drivers shared, ${routes.length === 1 ? 'this route ran at a loss' : 'these routes ran at a loss'}: ${routes.join(', ')}. See the detail in Profitability by departure.`,
  }),
  expenseDuplicateFound: (plate, linked) => ({
    title: `${plate}: a cost may be counted twice`,
    body: linked
      ? `A driver shared a cost identical to one you wrote for ${plate}. We linked them so it counts once; check it on the vehicle page.`
      : `A driver shared a cost similar to one you wrote for ${plate}. If it is the same money, link it on the vehicle page so it is not counted twice.`,
  }),
  advanceRequested: (driver, amount) => ({
    title: 'Advance to review',
    body: `${driver} asked for an advance of ${amount}. Review it in Advances.`,
  }),
  advanceUpdated: (step, amount, detail) => ({
    title: 'Your advance',
    body: {
      approved: `We approved your advance of ${amount}. We will transfer it shortly.`,
      rejected: `We did not approve your advance of ${amount}.${detail ? ` Reason: ${detail}` : ''}`,
      sent: `We transferred ${amount} as an advance. Reference: ${detail ?? '—'}. You repay it with a share of your weekly payouts.`,
      repaid: `You finished repaying your advance of ${amount}. Thank you!`,
      payment_confirmed: `We confirmed your payment of ${amount} toward the advance.`,
      payment_rejected: `We could not confirm your payment of ${amount} toward the advance.${detail ? ` Reason: ${detail}` : ''}`,
    }[step],
  }),
  stopProposalDecided: (step, name, detail) => ({
    title: 'We answered your locality',
    body: {
      approved: `We approved “${name}”: it is in VTP now and you can use it.`,
      merged: `“${name}” already existed${detail ? ` as ${detail}` : ''}: pick it from the list.`,
      rejected: `We could not add “${name}”.${detail ? ` Reason: ${detail}` : ''}`,
    }[step],
  }),
  driverLevelChanged: (level, up, held, benefits) => ({
    title: up ? `You moved up to level ${level}` : `You are now on level ${level}`,
    body: [
      up ? 'Congratulations! You earned it with your trips and ratings.' : '',
      !up && held === 'late'
        ? 'You have a late payment to the platform: catch up to get your level back.'
        : '',
      !up && held === 'documents'
        ? 'A document has expired (licence or medical certificate): renew it to get your level back.'
        : '',
      !up && held === 'suspended'
        ? 'Your account is suspended for ratings: your level comes back when it is lifted.'
        : '',
      !up && !held ? 'Your numbers no longer reach the previous level.' : '',
      benefits ? `On this level: ${benefits}` : '',
      'See what the next one asks in the app.',
    ]
      .filter(Boolean)
      .join(' '),
  }),
  goalsWeekly: (behind, overdue) => ({
    title: 'Platform goals to review',
    body: [
      behind.length ? `Behind schedule: ${behind.join(', ')}.` : '',
      overdue.length ? `Overdue milestones: ${overdue.join(', ')}.` : '',
      'See them in Administration, Goals.',
    ]
      .filter(Boolean)
      .join(' '),
  }),
  driverBalanceOwed: (items) => ({
    title: 'Drivers with an outstanding balance',
    body: `${items.map((i) => `${i.plate}: ${i.owed}`).join(' · ')}. This is what the driver owes after the split and advances; settle accounts in the day close once they are square.`,
  }),
  expenseDuplicatesWeekly: (plates) => ({
    title: 'Costs that may be counted twice',
    body: `${plates.length === 1 ? 'This vehicle has' : 'These vehicles have'} company costs similar to ones drivers shared: ${plates.join(', ')}. Link them or mark them as different on the vehicle page.`,
  }),
  vehicleUnavailable: (plate, breakdown, note) => ({
    title: breakdown ? `${plate}: vehicle broken down` : `${plate}: in maintenance`,
    body: `${note}. It cannot be assigned to departures until it is marked available.`,
  }),
  maintenanceDue: (name, overdue, when) =>
    overdue
      ? {
          title: `${name}: overdue`,
          body: `${name} is overdue (${when}). Do it soon: a car that is parked earns nothing.`,
        }
      : {
          title: `${name}: coming up`,
          body: `${name} is due ${when}. Mark it done in the app when you do it.`,
        },
  serviceSuspended: (route, reason) => ({
    title: 'No service for now',
    body: `${route}: ${reason}. Check your booking before going to the stop.`,
  }),
  serviceResumed: (route) => ({
    title: 'Service is back',
    body: `${route} is running again. Find your departure and book.`,
  }),
  departureAvailable: (from, to, date) => ({
    title: 'Departures are available',
    body: `There are departures from ${from} to ${to} on ${date}. Search them and book your seat.`,
  }),
  bookingMoved: (code, route, departs, plate) => ({
    title: 'Change of car',
    body: `Your booking ${code} (${route}) moved to the ${departs} departure${plate ? `, plate ${plate}` : ''}. Your ticket is still valid; nothing more to pay.`,
  }),
  driverAtStop: (stop, minutes, plate) => ({
    title: 'Your ride is here',
    body: `It is waiting at ${stop}${plate ? ` (plate ${plate})` : ''} for ${minutes} minutes. Have your QR or PIN ready.`,
  }),
  tripDelayed: (route, departs, minutes, reason) => ({
    title: minutes > 0 ? 'Your departure is late' : 'Your departure is back on time',
    body:
      minutes > 0
        ? `${route}: leaves ${minutes} min late (scheduled ${departs})${reason ? ` (reason: ${reason})` : ''}.`
        : `${route}: leaves on time, ${departs}.`,
  }),
  tripFilled: (route, departs) => ({
    title: 'Your departure is full enough',
    body: `${route}: enough passengers have paid, it leaves ${departs}. Arrive early.`,
  }),
  tripReminder: (route, departs, from) => ({
    title: 'Your trip is today',
    body: `${route}: you leave ${departs} from ${from}. Arrive early and have your QR code ready.`,
  }),
  tripDeparted: (route, plate) => ({
    title: 'Your trip has left',
    body: `${route}${plate ? ` · vehicle ${plate}` : ''} left its origin. If you board at a stop, start heading there.`,
  }),
  tripArrived: (route, stop) => ({
    title: 'You reached your stop',
    body: `${route}: the driver marked the vehicle as arrived at ${stop}.`,
  }),
  tripAssigned: (route, departs, plate) => ({
    title: 'You have a new trip',
    body: `${route}, ${departs}${plate ? ` · vehicle ${plate}` : ''}. Check the passenger list in the app.`,
  }),
  taxiAccepted: (plate, fare) => ({
    title: 'Your taxi is on its way',
    body: `A taxi accepted your request: plate ${plate}, fare ${fare}. Pay the driver.`,
  }),
  taxiCompleted: () => ({
    title: 'You arrived',
    body: 'How was your ride? Rate your driver.',
  }),
  taxiRequested: (terminal, passengers) => ({
    title: 'New taxi request',
    body: `${terminal}: ${passengers} ${passengers === 1 ? 'passenger' : 'passengers'}. The first company to take it gets it.`,
  }),
  organizationReviewed: (organization, decision, notes) =>
    decision === 'approve'
      ? {
          title: 'Your company was approved',
          body: `${organization} is now active on VTP. Open the portal to add its routes, schedules and team.`,
        }
      : {
          title:
            decision === 'reject' ? 'Your company was not approved' : 'Your company was suspended',
          body: `${organization}: ${notes ?? ''} If you have questions, reply to VTP support.`.trim(),
        },
  applicationReviewed: (status, notes) =>
    status === 'approved'
      ? {
          title: 'We verified your identity',
          body: 'Your application was approved. Now the company you chose decides whether to add you to its team.',
        }
      : status === 'changes_requested'
        ? {
            title: 'Your application needs changes',
            body: `${notes ?? ''} Fix it in the VTP Transport app and send it again.`.trim(),
          }
        : {
            title: 'Your application was not approved',
            body: notes ?? 'See the details in the VTP Transport app.',
          },
  applicationDecided: (organization, accepted) =>
    accepted
      ? {
          title: 'You are on the team',
          body: `${organization} added you to its team. Open the VTP Transport app to see your trips.`,
        }
      : {
          title: 'The company did not add you',
          body: `${organization} did not accept your application this time.`,
        },
  terminalLinkChanged: (event, organization) => {
    const texts = {
      requested: {
        title: `${organization} asks to link to your terminal`,
        body: `${organization} wants to operate at your terminal and let you read the QR codes of its staff and vehicles. Open the portal, Terminals tab, to accept or decline.`,
      },
      accepted: {
        title: `${organization} accepted your request`,
        body: `${organization} accepted the link with your line: it can now read the QR codes of your staff and vehicles.`,
      },
      declined: {
        title: `${organization} declined your request`,
        body: `${organization} declined the link with your line. You can contact them and ask again.`,
      },
      withdrawn: {
        title: `${organization} withdrew its request`,
        body: `${organization} cancelled its request to link to your terminal.`,
      },
      ended: {
        title: `${organization} ended the link`,
        body: `The link with ${organization} ended: the other organization's QR codes can no longer be read.`,
      },
    };
    return texts[event];
  },
  invitationReceived: (organization) => ({
    title: `${organization} invited you to VTP`,
    body: `${organization} invited you to its team. Sign in to VTP with this e-mail or phone to accept; the invitation expires in 7 days.`,
  }),
  departureCancelledStaff: (route, departs, bookings, refunds, reason) => ({
    title: 'A departure was cancelled',
    body: `${route}, ${departs}: ${reason} It affects ${bookings} ${bookings === 1 ? 'booking' : 'bookings'}${refunds ? ` and ${refunds} ${refunds === 1 ? 'refund' : 'refunds'} to make` : ''}. If it was not you, check your team.`,
  }),
  departureCancelled: (code, route, departs, reason, refund) => ({
    title: 'The company cancelled your trip',
    body: `${route}, ${departs} (booking ${code}): ${reason} ${refund ? `We will refund ${refund} in full the same way you paid.` : 'Your seats were released.'}`,
  }),
  paymentRejected: (code, reason) => ({
    title: 'We could not find your payment',
    body: `Booking ${code}: ${reason} Check the details and try again from the app.`,
  }),
  roadReportVerified: (category, place, route) => {
    const labels: Record<RoadReportCategory, string> = {
      bad_road: 'Damaged road',
      blocked_road: 'Impassable road',
      bridge_damaged: 'Damaged or closed bridge',
      vehicle_broken: 'Broken-down vehicle',
      no_fuel: 'No fuel',
      delay: 'Delays',
      service_suspended: 'Suspended departures',
      irregular_fare: 'Irregular fare',
      incomplete_route: 'Incomplete route',
      security: 'Safety problem',
      accessibility: 'Accessibility problem',
      water_low: 'River: low water',
      water_rough: 'River: rough water',
      river_debris: 'River: logs or debris',
      dock_closed: 'Dock closed',
    };
    return {
      title: 'Notice on your route',
      body: `${labels[category]} at ${place}. Your trip (${route}) may be affected: check the status before you leave.`,
    };
  },
  referralReward: (days) => ({
    title: 'Your invitation worked',
    body: `A friend you invited paid for their first trip. Your next booking has no service fee: use it within ${days} days.`,
  }),
  tripPackExpiring: (code, remaining, expires) => ({
    title: 'Your trip pack expires soon',
    body: `Your trip pack ${code} has ${remaining} ${remaining === 1 ? 'trip' : 'trips'} left and expires on ${expires}. Unused trips are lost: book them in the app.`,
  }),
  tripPackExtended: (code, days, expires) => ({
    title: 'We extended your trip pack',
    body: `Your trip pack ${code} now expires on ${expires} (${days} more days). It is a one-time extension: make the most of your remaining trips.`,
  }),
  tripPackActivated: (code, trips, stretch, expires) => ({
    title: 'Trip pack activated',
    body: `Your trip pack ${code} (${trips} trips, ${stretch}) is paid and expires on ${expires}. Use it when booking in the app.`,
  }),
  tripPackPaymentRejected: (code, reason) => ({
    title: 'We could not find your payment',
    body: `Trip pack ${code}: ${reason} Check the details and try again from the app.`,
  }),
  documentExpiring: (kind, date, expired) => {
    const name = DOCUMENT_NAMES.en[kind];
    return expired
      ? {
          title: `Your ${name} expired`,
          body: `Your ${name} expired on ${date}. Upload a current one in Drive with VTP; ${kind === 'liability_insurance' ? 'until we approve it, your vehicle cannot take rides' : 'until we approve it, you cannot go online'}.`,
        }
      : {
          title: `Your ${name} expires soon`,
          body: `Your ${name} expires on ${date}. Upload the new one in Drive with VTP before then to keep getting rides.`,
        };
  },
  vehicleDocumentExpiring: (plate, kind, date, expired) => {
    const name = DOCUMENT_NAMES.en[kind];
    return {
      title: expired ? `A document of ${plate} expired` : `A document of ${plate} expires soon`,
      body: `The ${name} of vehicle ${plate} ${expired ? 'expired' : 'expires'} on ${date}. Update it in the portal, under Fleet${kind === 'insurance' ? ': without a current policy the vehicle takes no rides' : ''}.`,
    };
  },
  transportPermitExpiring: (date, expired) => ({
    title: expired ? 'The transport permit expired' : 'The transport permit expires soon',
    body: `Your organization's transport permit ${expired ? 'expired' : 'expires'} on ${date}. Upload the renewed copy in the portal, under Company documents, so the platform can review it.`,
  }),
  documentRenewalReviewed: (kind, accepted, reason) => {
    const name = DOCUMENT_NAMES.en[kind];
    return accepted
      ? { title: 'Document approved', body: `We approved your new ${name}. You are up to date.` }
      : {
          title: 'Check your document',
          body: `We could not approve your new ${name}: ${reason ?? 'it is not valid'}. Upload another one in Drive with VTP.`,
        };
  },
  safetyAlert: (reporter, plate, route) => ({
    title: '🚨 Emergency on a ride',
    body:
      reporter === 'automatic'
        ? `The passenger of ride ${plate} (${route}) did not answer "Is everything OK?" and the ride is still going. Call them now and check the portal, under Emergencies.`
        : `The ${reporter === 'driver' ? 'driver' : 'passenger'} of ride ${plate} (${route}) pressed Emergency. Attend to it now in the portal, under Emergencies.`,
  }),
  safetyEscalation: (minutes, plate, route) => ({
    title: '🚨 Emergency NOT ATTENDED',
    body: `Nobody has taken the alert for ride ${plate} (${route}) in ${minutes} min. Open the portal, under Emergencies, take the alert and call the person who sent it.`,
  }),
  rideCheckin: () => ({
    title: 'Is everything OK on your ride?',
    body: 'Your ride is taking longer than usual. Tap to tell us you are fine; if you need help, use the Emergency button.',
  }),
  driverRatingLow: (average, suspended) =>
    suspended
      ? {
          title: 'Your driver account is suspended',
          body: `Your average rating dropped to ${average}. While VTP reviews your case you cannot go online; we will contact you to talk it over.`,
        }
      : {
          title: 'Your rating is going down',
          body: `Your average rating is ${average}. Mind punctuality, manners and driving: below 4.0 the account is suspended for review.`,
        },
  driverSuspensionLifted: (notes) => ({
    title: 'You can go online again',
    body: `VTP lifted your account's suspension: ${notes} Your average counts again from now on.`,
  }),
  lineDriverRatingLow: (driver, average) => ({
    title: 'A driver has low ratings',
    body: `The average rating of ${driver} is ${average}. Check their rides and comments in the portal.`,
  }),
  commissionChanged: (rate, from) => ({
    title: "VTP's commission is changing",
    body: `From ${from}, the commission on each ride you do with VTP will be ${rate}%. See it in My earnings.`,
  }),
  commissionScheduled: (rate, from) => ({
    title: "VTP's commission is changing",
    body: rate
      ? `From ${from}, the service fee on your tickets will be ${rate}%. See it in Settlements, with its history.`
      : `From ${from}, your service fee goes back to VTP's general rate.`,
  }),
  refundsScheduled: (tiers, from, suburban) => ({
    title: 'Refunds are changing',
    body: `From ${from}, on ${suburban ? 'suburban routes' : 'intercity routes'}, ${
      tiers
        ? `passengers will get: ${tiers.map((t) => `${t.percent}% if they cancel ${t.hoursBefore === 0 ? 'up to departure' : `at least ${formatHoursBefore(t.hoursBefore)} ahead`}`).join('; ')}; after that, nothing`
        : "VTP's general rules apply again"
    }.`,
  }),
  settingScheduleCancelled: (what) => ({
    title: 'Change cancelled',
    body: `VTP cancelled the scheduled change to ${what === 'commission' ? 'your commission' : 'refunds'}: today's values still apply.`,
  }),
  payoutAccountChanged: (hoursOnHold) => ({
    title: 'Your payout account was changed',
    body: `The account where you get paid was changed. For security, the first payment to this account waits ${hoursOnHold} hours. If it was not you, sign out your other sessions and tell support.`,
  }),
  reconciliationMismatch: (lines) => ({
    title: 'The daily reconciliation does not add up',
    body: `${lines.join(' ')} Check it in Settlements.`,
  }),
  moneySettingChanged: (what, by) => ({
    title: 'A money setting changed',
    body: `${by} changed: ${what}. If you did not expect it, check the change history and tell support.`,
  }),
  payoutSent: (amount, reference) => ({
    title: 'We paid you',
    body: `We transferred ${amount} to your account in My earnings. Reference: ${reference}.`,
  }),
  debtPaymentReported: (driver, amount) => ({
    title: 'Commission payment to check',
    body: `${driver} reported paying ${amount} in commissions. Check it in Settlements.`,
  }),
  debtPaymentReviewed: (amount, confirmed, reason) =>
    confirmed
      ? {
          title: 'We received your payment',
          body: `We confirmed your payment of ${amount}. It is in your balance in My earnings.`,
        }
      : {
          title: 'We could not find your payment',
          body: `We could not confirm your payment of ${amount}: ${reason ?? 'check the details'}. Report it again in My earnings.`,
        },
  footer: 'VTP · Ground transport in Venezuela. This is an automatic message.',
};

const ptBR: NotificationMessages = {
  otp: (code, minutes) => ({
    title: `Seu código VTP: ${code}`,
    body: `Seu código para entrar no VTP é ${code}. Ele vence em ${minutes} minutos. Se você não pediu, ignore este e-mail; o VTP nunca vai pedi-lo a você.`,
  }),
  passwordReset: (code, minutes) => ({
    title: `Código para trocar sua senha do VTP: ${code}`,
    body: `Use o código ${code} para escolher uma nova senha. Ele vence em ${minutes} minutos. Se você não pediu, ignore este e-mail: sua senha não muda.`,
  }),
  newDeviceSignIn: (device, when) => ({
    title: 'Novo acesso à sua conta VTP',
    body: `Em ${when} (horário da Venezuela) sua conta foi acessada a partir de ${device}. Se foi você, não precisa fazer nada. Se não foi, entre em Minha conta, encerre as outras sessões e troque sua senha.`,
  }),
  paymentConfirmed: (code, route, departs) => ({
    title: 'Pagamento confirmado',
    body: `Sua reserva ${code} (${route}, ${departs}) está paga. Mostre o QR code de cada passageiro ao embarcar.`,
  }),
  bookingCancelled: (code, refund) => ({
    title: 'Reserva cancelada',
    body: refund
      ? `Você cancelou a reserva ${code}. Vamos devolver ${refund} pelo mesmo meio do pagamento.`
      : `Você cancelou a reserva ${code}. Pela política de cancelamento não há reembolso.`,
  }),
  refundSent: (code, amount, reference) => ({
    title: 'Devolvemos seu dinheiro',
    body: `Devolvemos ${amount} da reserva ${code}. Referência da devolução: ${reference}.`,
  }),
  departureReleased: (route, when, passengers) => ({
    title: `Saída devolvida com passageiros: ${route}`,
    body: `Um motorista devolveu a saída de ${when}, que tem ${passengers} ${passengers === 1 ? 'passageiro' : 'passageiros'} com reserva. Atribua outro motorista e veículo o quanto antes.`,
  }),
  tourismConfirmed: (code, what) => ({
    title: 'Reserva de turismo confirmada',
    body: `Sua reserva ${code} (${what}) está confirmada. O comprovante está em Minhas reservas de turismo.`,
  }),
  tourismCancelled: (code, detail) => ({
    title: 'Reserva de turismo cancelada',
    body: `Sua reserva ${code}: ${detail}`,
  }),
  tourismReviewReply: (offer, reply) => ({
    title: 'Responderam à sua avaliação',
    body: `Sobre ${offer}: “${reply}”`,
  }),
  tourismPaymentRejected: (code, reason) => ({
    title: 'Não encontramos o pagamento da reserva',
    body: `Não encontramos seu pagamento: ${reason}. Você pode tentar novamente.`,
  }),
  helpNews: (title) => ({
    title: 'Novidade na VTP',
    body: `${title}. Abra a Ajuda para ler.`,
  }),
  supportReplied: (code, subject) => ({
    title: 'O suporte respondeu à sua solicitação',
    body: `Respondemos à sua solicitação ${code} (“${subject}”). Abra Ajuda e suporte para ler a resposta e responder.`,
  }),
  supportRequestReceived: (code, subject, again) => ({
    title: again ? 'Alguém escreveu ao suporte de novo' : 'Nova solicitação de suporte',
    body: `${again ? 'Há uma nova mensagem em' : 'Chegou a solicitação'} ${code} (“${subject}”). Abra Solicitações de suporte para atender.`,
  }),
  problemReportAnswered: (code) => ({
    title: 'Seu relato foi respondido',
    body: `A empresa respondeu ao seu relato da reserva ${code}. Abra Minha Reserva para ler a resposta.`,
  }),
  problemReportReceived: (code, variant) => ({
    title:
      variant === 'reminder'
        ? 'Relato sem resposta'
        : variant === 'followup'
          ? 'O passageiro respondeu'
          : 'Um passageiro relatou um problema',
    body:
      variant === 'reminder'
        ? `O suporte da VTP lembra que o relato da reserva ${code} continua sem resposta. Abra Incidências para responder ao passageiro.`
        : variant === 'followup'
          ? `O passageiro da reserva ${code} respondeu à sua resposta e o relato voltou a ficar pendente. Abra Incidências para ler.`
          : `Um passageiro relatou um problema na viagem (reserva ${code}). Abra Incidências para ler e responder.`,
  }),
  taxiDriverReleased: () => ({
    title: 'Seu motorista não pôde fazer a viagem',
    body: 'Seu pedido continua aberto e outro motorista pode aceitá-lo. Você não precisa fazer nem pagar nada.',
  }),
  taxiNoShow: (fee) => ({
    title: 'Sua viagem foi cancelada: não apareceu',
    body: fee
      ? `O motorista esperou e você não apareceu. Você pagará uma taxa de ${fee} na sua próxima viagem de táxi ou moto.`
      : 'O motorista esperou e você não apareceu, então a viagem foi cancelada.',
  }),
  bookingTicketEmail: (route, when, code, link) => ({
    title: `Seus bilhetes VTP: ${route}`,
    body: `Sua reserva ${code} está confirmada.\n\nViagem: ${route}\nPartida: ${when}\n\nVeja seus bilhetes (QR code) aqui, com o número do documento de qualquer passageiro:\n${link}\n\nMostre o QR ao embarcar e guarde este e-mail.`,
  }),
  taxiExpired: () => ({
    title: 'Ninguém aceitou seu pedido',
    body: 'Nenhum motorista aceitou a tempo. Veja as próximas saídas de ônibus ou carro compartilhado do mesmo trecho, ou peça outro táxi ou moto quando quiser.',
  }),
  taxiDriverAnnounced: (time) => ({
    title: 'Um motorista vai fazer o seu trecho',
    body: `Um motorista avisou que sai às ${time}. O seu pedido continua aberto: ele pode aceitá-lo.`,
  }),
  taxiNoDriver: () => ({
    title: 'Ninguém aceitou seu pedido ainda',
    body: 'Ele continua aberto por mais alguns minutos. Enquanto isso, veja as próximas saídas de ônibus ou carro compartilhado do mesmo trecho.',
  }),
  taxiPickedUp: () => ({
    title: 'Sua viagem começou',
    body: 'O motorista buscou você. Boa viagem!',
  }),
  taxiCancelledByPassenger: () => ({
    title: 'O passageiro cancelou a viagem',
    body: 'O passageiro cancelou a viagem que você havia aceitado. Você não precisa mais ir.',
  }),
  connectionAtRisk: (firstRoute, arrival, nextRoute, departs, alternative) => ({
    title: 'Sua conexão pode falhar',
    body: `${firstRoute} chegaria ${arrival} e sua saída de ${nextRoute} é ${departs}: você pode não alcançar.${alternative ? ` Há outra saída ${alternative}.` : ''} Veja as opções na sua reserva.`,
  }),
  profitabilityWeekly: (routes) => ({
    title: 'Rotas que perderam dinheiro nesta semana',
    body: `Com os custos que seus motoristas compartilharam, ${routes.length === 1 ? 'esta rota deu prejuízo' : 'estas rotas deram prejuízo'}: ${routes.join(', ')}. Veja o detalhe em Rentabilidade por saída.`,
  }),
  expenseDuplicateFound: (plate, linked) => ({
    title: `${plate}: um custo pode estar repetido`,
    body: linked
      ? `Um motorista compartilhou um custo idêntico a um que você registrou para ${plate}. Vinculamos os dois para contar uma só vez; confira na ficha do veículo.`
      : `Um motorista compartilhou um custo parecido com um que você registrou para ${plate}. Se for o mesmo dinheiro, vincule na ficha do veículo para não contar duas vezes.`,
  }),
  advanceRequested: (driver, amount) => ({
    title: 'Adiantamento para revisar',
    body: `${driver} pediu um adiantamento de ${amount}. Revise em Adiantamentos.`,
  }),
  advanceUpdated: (step, amount, detail) => ({
    title: 'Seu adiantamento',
    body: {
      approved: `Aprovamos seu adiantamento de ${amount}. Vamos transferir em breve.`,
      rejected: `Não aprovamos seu adiantamento de ${amount}.${detail ? ` Motivo: ${detail}` : ''}`,
      sent: `Transferimos ${amount} de adiantamento. Referência: ${detail ?? '—'}. Você devolve com uma parte dos seus pagamentos semanais.`,
      repaid: `Você terminou de devolver seu adiantamento de ${amount}. Obrigado!`,
      payment_confirmed: `Confirmamos seu pagamento de ${amount} do adiantamento.`,
      payment_rejected: `Não conseguimos confirmar seu pagamento de ${amount} do adiantamento.${detail ? ` Motivo: ${detail}` : ''}`,
    }[step],
  }),
  stopProposalDecided: (step, name, detail) => ({
    title: 'Respondemos sua localidade',
    body: {
      approved: `Aprovamos “${name}”: já está no VTP e você pode usá-la.`,
      merged: `“${name}” já existia${detail ? ` como ${detail}` : ''}: escolha na lista.`,
      rejected: `Não conseguimos adicionar “${name}”.${detail ? ` Motivo: ${detail}` : ''}`,
    }[step],
  }),
  driverLevelChanged: (level, up, held, benefits) => ({
    title: up ? `Você subiu para o nível ${level}` : `Agora você está no nível ${level}`,
    body: [
      up ? 'Parabéns! Você conquistou com suas viagens e avaliações.' : '',
      !up && held === 'late'
        ? 'Você tem um pagamento atrasado à plataforma: regularize para recuperar seu nível.'
        : '',
      !up && held === 'documents'
        ? 'Um documento venceu (CNH ou atestado médico): renove para recuperar seu nível.'
        : '',
      !up && held === 'suspended'
        ? 'Sua conta está suspensa por avaliações: seu nível volta quando for liberada.'
        : '',
      !up && !held ? 'Seus números não alcançam mais o nível anterior.' : '',
      benefits ? `Neste nível: ${benefits}` : '',
      'Veja no app o que falta para o próximo.',
    ]
      .filter(Boolean)
      .join(' '),
  }),
  goalsWeekly: (behind, overdue) => ({
    title: 'Metas da plataforma para revisar',
    body: [
      behind.length ? `Atrasadas: ${behind.join(', ')}.` : '',
      overdue.length ? `Marcos vencidos: ${overdue.join(', ')}.` : '',
      'Veja em Administração, Metas.',
    ]
      .filter(Boolean)
      .join(' '),
  }),
  driverBalanceOwed: (items) => ({
    title: 'Motoristas com saldo devedor',
    body: `${items.map((i) => `${i.plate}: ${i.owed}`).join(' · ')}. É o que o motorista deve após a divisão e os vales; salde as contas no fechamento do dia quando estiverem em dia.`,
  }),
  expenseDuplicatesWeekly: (plates) => ({
    title: 'Custos que podem estar contados duas vezes',
    body: `${plates.length === 1 ? 'Este veículo tem' : 'Estes veículos têm'} custos da empresa parecidos com os que os motoristas compartilharam: ${plates.join(', ')}. Vincule ou marque como diferentes na ficha do veículo.`,
  }),
  vehicleUnavailable: (plate, breakdown, note) => ({
    title: breakdown ? `${plate}: veículo com defeito` : `${plate}: em manutenção`,
    body: `${note}. Não poderá ser atribuído a saídas até ser marcado como disponível.`,
  }),
  maintenanceDue: (name, overdue, when) =>
    overdue
      ? {
          title: `${name}: atrasado`,
          body: `${name} passou do prazo (${when}). Faça logo: carro parado não ganha.`,
        }
      : {
          title: `${name}: chegando`,
          body: `${name} vence ${when}. Marque como feito no app quando fizer.`,
        },
  serviceSuspended: (route, reason) => ({
    title: 'Sem serviço por enquanto',
    body: `${route}: ${reason}. Confira sua reserva antes de ir à parada.`,
  }),
  serviceResumed: (route) => ({
    title: 'O serviço voltou',
    body: `${route} está funcionando de novo. Procure sua saída e reserve.`,
  }),
  departureAvailable: (from, to, date) => ({
    title: 'Já há saídas',
    body: `Há saídas de ${from} para ${to} em ${date}. Procure e reserve seu assento.`,
  }),
  bookingMoved: (code, route, departs, plate) => ({
    title: 'Troca de carro',
    body: `Sua reserva ${code} (${route}) passou para a saída de ${departs}${plate ? `, placa ${plate}` : ''}. Seu bilhete continua válido; não paga nada a mais.`,
  }),
  driverAtStop: (stop, minutes, plate) => ({
    title: 'Seu carro chegou',
    body: `Ele espera em ${stop}${plate ? ` (placa ${plate})` : ''} por ${minutes} minutos. Tenha seu QR ou PIN em mãos.`,
  }),
  tripDelayed: (route, departs, minutes, reason) => ({
    title: minutes > 0 ? 'Sua saída está atrasada' : 'Sua saída voltou ao horário',
    body:
      minutes > 0
        ? `${route}: sai ${minutes} min mais tarde (original ${departs})${reason ? ` (motivo: ${reason})` : ''}.`
        : `${route}: sai no horário, ${departs}.`,
  }),
  tripFilled: (route, departs) => ({
    title: 'Sua saída está confirmada',
    body: `${route}: já há passageiros suficientes, sai ${departs}. Chegue com antecedência.`,
  }),
  tripReminder: (route, departs, from) => ({
    title: 'Sua viagem é hoje',
    body: `${route}: você sai ${departs} de ${from}. Chegue com antecedência e tenha seu QR code à mão.`,
  }),
  tripDeparted: (route, plate) => ({
    title: 'Sua viagem já saiu',
    body: `${route}${plate ? ` · veículo ${plate}` : ''} saiu da origem. Se vai embarcar em uma parada, vá se dirigindo.`,
  }),
  tripArrived: (route, stop) => ({
    title: 'Você chegou ao seu destino',
    body: `${route}: o motorista registrou a chegada em ${stop}.`,
  }),
  tripAssigned: (route, departs, plate) => ({
    title: 'Você recebeu uma viagem',
    body: `${route}, ${departs}${plate ? ` · veículo ${plate}` : ''}. Veja a lista de passageiros no app.`,
  }),
  taxiAccepted: (plate, fare) => ({
    title: 'Seu táxi está a caminho',
    body: `Um táxi aceitou seu pedido: placa ${plate}, tarifa ${fare}. Pague ao motorista.`,
  }),
  taxiCompleted: () => ({
    title: 'Você chegou',
    body: 'Como foi a corrida? Avalie o seu motorista.',
  }),
  taxiRequested: (terminal, passengers) => ({
    title: 'Novo pedido de táxi',
    body: `${terminal}: ${passengers} ${passengers === 1 ? 'passageiro' : 'passageiros'}. A primeira cooperativa que aceitar leva.`,
  }),
  organizationReviewed: (organization, decision, notes) =>
    decision === 'approve'
      ? {
          title: 'Sua empresa foi aprovada',
          body: `${organization} já está ativa no VTP. Entre no portal para cadastrar rotas, horários e equipe.`,
        }
      : {
          title:
            decision === 'reject' ? 'Sua empresa não foi aprovada' : 'Sua empresa foi suspensa',
          body: `${organization}: ${notes ?? ''} Em caso de dúvidas, responda ao suporte do VTP.`.trim(),
        },
  applicationReviewed: (status, notes) =>
    status === 'approved'
      ? {
          title: 'Verificamos sua identidade',
          body: 'Sua solicitação foi aprovada. Agora a empresa que você escolheu decide se você entra na equipe.',
        }
      : status === 'changes_requested'
        ? {
            title: 'Sua solicitação precisa de ajustes',
            body: `${notes ?? ''} Corrija no app VTP Transporte e envie de novo.`.trim(),
          }
        : {
            title: 'Sua solicitação não foi aprovada',
            body: notes ?? 'Veja os detalhes no app VTP Transporte.',
          },
  applicationDecided: (organization, accepted) =>
    accepted
      ? {
          title: 'Você entrou na equipe',
          body: `${organization} adicionou você à equipe. Abra o app VTP Transporte para ver suas viagens.`,
        }
      : {
          title: 'A empresa não adicionou você',
          body: `${organization} não aceitou sua solicitação desta vez.`,
        },
  terminalLinkChanged: (event, organization) => {
    const texts = {
      requested: {
        title: `${organization} pede vínculo com seu terminal`,
        body: `${organization} quer operar no seu terminal e permitir que você leia os QR da sua equipe e dos seus veículos. Abra o portal, aba Terminais, para aceitar ou recusar.`,
      },
      accepted: {
        title: `${organization} aceitou sua solicitação`,
        body: `${organization} aceitou o vínculo com sua linha: agora pode ler os QR da sua equipe e dos seus veículos.`,
      },
      declined: {
        title: `${organization} recusou sua solicitação`,
        body: `${organization} recusou o vínculo com sua linha. Você pode falar com eles e pedir de novo.`,
      },
      withdrawn: {
        title: `${organization} retirou a solicitação`,
        body: `${organization} cancelou o pedido de vínculo com seu terminal.`,
      },
      ended: {
        title: `${organization} encerrou o vínculo`,
        body: `O vínculo com ${organization} foi encerrado: os QR da outra organização não podem mais ser lidos.`,
      },
    };
    return texts[event];
  },
  invitationReceived: (organization) => ({
    title: `${organization} convidou você para o VTP`,
    body: `${organization} convidou você para a equipe. Entre no VTP com este e-mail ou telefone para aceitar; o convite vence em 7 dias.`,
  }),
  departureCancelledStaff: (route, departs, bookings, refunds, reason) => ({
    title: 'Uma saída foi cancelada',
    body: `${route}, ${departs}: ${reason} Afeta ${bookings} ${bookings === 1 ? 'reserva' : 'reservas'}${refunds ? ` e ${refunds} ${refunds === 1 ? 'reembolso' : 'reembolsos'} a fazer` : ''}. Se não foi você, verifique sua equipe.`,
  }),
  departureCancelled: (code, route, departs, reason, refund) => ({
    title: 'A empresa cancelou sua viagem',
    body: `${route}, ${departs} (reserva ${code}): ${reason} ${refund ? `Vamos devolver ${refund} integralmente pelo mesmo meio do pagamento.` : 'Seus assentos foram liberados.'}`,
  }),
  paymentRejected: (code, reason) => ({
    title: 'Não encontramos seu pagamento',
    body: `Reserva ${code}: ${reason} Confira os dados e tente de novo pelo app.`,
  }),
  roadReportVerified: (category, place, route) => {
    const labels: Record<RoadReportCategory, string> = {
      bad_road: 'Estrada danificada',
      blocked_road: 'Estrada intransitável',
      bridge_damaged: 'Ponte danificada ou fechada',
      vehicle_broken: 'Veículo quebrado',
      no_fuel: 'Falta de combustível',
      delay: 'Atrasos',
      service_suspended: 'Saídas suspensas',
      irregular_fare: 'Tarifa irregular',
      incomplete_route: 'Percurso incompleto',
      security: 'Problema de segurança',
      accessibility: 'Problema de acessibilidade',
      water_low: 'Rio: pouca água',
      water_rough: 'Rio: ondas fortes',
      river_debris: 'Rio: troncos ou destroços',
      dock_closed: 'Embarcadouro fechado',
    };
    return {
      title: 'Aviso na sua rota',
      body: `${labels[category]} em ${place}. Sua viagem (${route}) pode ser afetada: veja o estado antes de sair.`,
    };
  },
  referralReward: (days) => ({
    title: 'Seu convite funcionou',
    body: `Um amigo que você convidou pagou a primeira viagem. Sua próxima reserva fica sem taxa de serviço: use em até ${days} dias.`,
  }),
  tripPackExpiring: (code, remaining, expires) => ({
    title: 'Seu pacote está vencendo',
    body: `Seu pacote ${code} tem ${remaining} ${remaining === 1 ? 'viagem' : 'viagens'} e vence em ${expires}. Viagens não usadas se perdem: reserve-as no app.`,
  }),
  tripPackExtended: (code, days, expires) => ({
    title: 'Estendemos a validade do seu pacote',
    body: `Seu pacote ${code} agora vence em ${expires} (mais ${days} dias). É uma única extensão: aproveite as viagens que restam.`,
  }),
  tripPackActivated: (code, trips, stretch, expires) => ({
    title: 'Pacote ativado',
    body: `Seu pacote ${code} (${trips} viagens, ${stretch}) está pago e vence em ${expires}. Use-o ao reservar no app.`,
  }),
  tripPackPaymentRejected: (code, reason) => ({
    title: 'Não encontramos seu pagamento',
    body: `Pacote ${code}: ${reason} Revise os dados e tente novamente pelo app.`,
  }),
  documentExpiring: (kind, date, expired) => {
    const name = DOCUMENT_NAMES['pt-BR'][kind];
    return expired
      ? {
          title: `Documento vencido: ${name}`,
          body: `O documento (${name}) venceu em ${date}. Envie uma cópia válida em Dirija com a VTP; ${kind === 'liability_insurance' ? 'até aprovarmos, seu veículo não pode aceitar viagens' : 'até aprovarmos, você não pode ficar online'}.`,
        }
      : {
          title: `Documento vencendo: ${name}`,
          body: `O documento (${name}) vence em ${date}. Envie a cópia nova em Dirija com a VTP antes dessa data para continuar recebendo viagens.`,
        };
  },
  vehicleDocumentExpiring: (plate, kind, date, expired) => {
    const name = DOCUMENT_NAMES['pt-BR'][kind];
    return {
      title: expired ? `Venceu um documento de ${plate}` : `Vence um documento de ${plate}`,
      body: `Veículo ${plate}: ${name} ${expired ? 'vencido' : 'vencendo'} (${date}). Atualize-o no portal, em Frota${kind === 'insurance' ? ': sem apólice válida o veículo não aceita viagens' : ''}.`,
    };
  },
  transportPermitExpiring: (date, expired) => ({
    title: expired ? 'A licença de transporte venceu' : 'A licença de transporte vence em breve',
    body: `A licença de transporte da sua organização ${expired ? 'venceu' : 'vence'} em ${date}. Envie a cópia renovada no portal, em Documentos da empresa, para a plataforma revisá-la.`,
  }),
  documentRenewalReviewed: (kind, accepted, reason) => {
    const name = DOCUMENT_NAMES['pt-BR'][kind];
    return accepted
      ? {
          title: 'Documento aprovado',
          body: `Aprovamos a cópia nova do documento (${name}). Está tudo em dia.`,
        }
      : {
          title: 'Revise seu documento',
          body: `Não pudemos aprovar a cópia nova do documento (${name}): ${reason ?? 'não é válida'}. Envie outro em Dirija com a VTP.`,
        };
  },
  safetyAlert: (reporter, plate, route) => ({
    title: '🚨 Emergência em uma corrida',
    body:
      reporter === 'automatic'
        ? `O passageiro da corrida ${plate} (${route}) não respondeu a "Está tudo bem?" e a corrida continua. Ligue agora e veja no portal, em Emergências.`
        : `${reporter === 'driver' ? 'O motorista' : 'O passageiro'} da corrida ${plate} (${route}) tocou em Emergência. Atenda agora no portal, em Emergências.`,
  }),
  safetyEscalation: (minutes, plate, route) => ({
    title: '🚨 Emergência SEM ATENDIMENTO',
    body: `Ninguém assumiu o alerta da corrida ${plate} (${route}) há ${minutes} min. Entre já no portal, em Emergências, assuma o alerta e ligue para quem o enviou.`,
  }),
  rideCheckin: () => ({
    title: 'Está tudo bem na sua corrida?',
    body: 'Sua corrida está demorando mais que o normal. Toque para avisar que está bem; se precisar de ajuda, use o botão de Emergência.',
  }),
  driverRatingLow: (average, suspended) =>
    suspended
      ? {
          title: 'Sua conta de motorista está suspensa',
          body: `Sua avaliação média caiu para ${average}. Enquanto a VTP revisa seu caso você não pode ficar online; entraremos em contato para conversar.`,
        }
      : {
          title: 'Sua avaliação está caindo',
          body: `Sua avaliação média é ${average}. Cuide da pontualidade, do atendimento e da direção: abaixo de 4,0 a conta é suspensa para revisão.`,
        },
  driverSuspensionLifted: (notes) => ({
    title: 'Você já pode voltar a ficar online',
    body: `A VTP retirou a suspensão da sua conta: ${notes} Sua média volta a contar a partir de agora.`,
  }),
  lineDriverRatingLow: (driver, average) => ({
    title: 'Um motorista tem avaliações baixas',
    body: `A avaliação média de ${driver} é ${average}. Veja as corridas e os comentários no portal.`,
  }),
  commissionChanged: (rate, from) => ({
    title: 'A comissão da VTP vai mudar',
    body: `A partir de ${from}, a comissão de cada corrida que você fizer com a VTP será de ${rate}%. Veja em Meus ganhos.`,
  }),
  commissionScheduled: (rate, from) => ({
    title: 'A comissão da VTP vai mudar',
    body: rate
      ? `A partir de ${from}, a taxa de serviço dos seus bilhetes será de ${rate}%. Veja em Liquidações, com o histórico.`
      : `A partir de ${from}, a sua taxa de serviço volta ao valor geral da VTP.`,
  }),
  refundsScheduled: (tiers, from, suburban) => ({
    title: 'Os reembolsos vão mudar',
    body: `A partir de ${from}, ${suburban ? 'nas rotas suburbanas' : 'nas rotas entre cidades'}, ${
      tiers
        ? `o passageiro receberá: ${tiers.map((t) => `${t.percent}% se cancelar ${t.hoursBefore === 0 ? 'até a saída' : `com pelo menos ${formatHoursBefore(t.hoursBefore)} de antecedência`}`).join('; ')}; depois, nada`
        : 'voltam as regras gerais da VTP'
    }.`,
  }),
  settingScheduleCancelled: (what) => ({
    title: 'Mudança cancelada',
    body: `A VTP cancelou a mudança programada ${what === 'commission' ? 'da sua comissão' : 'dos reembolsos'}: continuam valendo os valores de hoje.`,
  }),
  payoutAccountChanged: (hoursOnHold) => ({
    title: 'Sua conta de recebimento foi alterada',
    body: `A conta onde você recebe seus pagamentos foi alterada. Por segurança, o primeiro pagamento para esta conta espera ${hoursOnHold} horas. Se não foi você, encerre suas sessões e avise o suporte.`,
  }),
  reconciliationMismatch: (lines) => ({
    title: 'A conciliação diária não fecha',
    body: `${lines.join(' ')} Verifique em Liquidações.`,
  }),
  moneySettingChanged: (what, by) => ({
    title: 'Uma configuração de dinheiro mudou',
    body: `${by} alterou: ${what}. Se você não esperava, verifique o histórico de alterações e avise o suporte.`,
  }),
  payoutSent: (amount, reference) => ({
    title: 'Pagamos você',
    body: `Transferimos ${amount} para a sua conta de Meus ganhos. Referência: ${reference}.`,
  }),
  debtPaymentReported: (driver, amount) => ({
    title: 'Pagamento de comissões a verificar',
    body: `${driver} informou que pagou ${amount} de comissões. Verifique em Liquidações.`,
  }),
  debtPaymentReviewed: (amount, confirmed, reason) =>
    confirmed
      ? {
          title: 'Recebemos seu pagamento',
          body: `Confirmamos seu pagamento de ${amount}. Já está no seu saldo em Meus ganhos.`,
        }
      : {
          title: 'Não encontramos seu pagamento',
          body: `Não pudemos confirmar seu pagamento de ${amount}: ${reason ?? 'revise os dados'}. Informe-o de novo em Meus ganhos.`,
        },
  footer: 'VTP · Transporte rodoviário na Venezuela. Esta é uma mensagem automática.',
};

export const NOTIFICATION_MESSAGES: Record<Locale, NotificationMessages> = {
  es,
  en,
  'pt-BR': ptBR,
};

export function notificationMessages(locale: Locale | null | undefined): NotificationMessages {
  return NOTIFICATION_MESSAGES[locale ?? DEFAULT_LOCALE];
}
