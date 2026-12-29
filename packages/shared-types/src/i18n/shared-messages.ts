// Only type imports from ../api: those modules derive their Spanish constants from this file.
import type { BookingStatus } from '../api/bookings.js';
import type { VehicleAmenity } from '../api/fleet.js';
import type { ApiErrorCode, ApiErrorReason } from '../api/errors.js';
import type { ServiceClass, StopKind, TransportMode } from '../api/network.js';
import type { OrganizationType } from '../api/organizations.js';
import type { PaymentMethod, PaymentStatus } from '../api/payments.js';
import type { TaxiDirection, TaxiRideStatus } from '../api/taxi.js';
import type { Locale } from './locales.js';

/**
 * Texts every passenger-facing surface shares: statuses, labels and error messages. Spanish is
 * the source; the other languages must provide exactly the same keys (the type enforces it).
 */
export interface SharedMessages {
  stopKind: Record<StopKind, string>;
  serviceClass: Record<ServiceClass, string>;
  vehicleAmenity: Record<VehicleAmenity, string>;
  transportMode: Record<TransportMode, string>;
  organizationType: Record<OrganizationType, string>;
  bookingStatus: Record<BookingStatus, string>;
  paymentMethod: Record<PaymentMethod, string>;
  paymentStatus: Record<PaymentStatus, string>;
  taxiDirection: Record<TaxiDirection, string>;
  taxiRideStatus: Record<TaxiRideStatus, string>;
  /** What the passenger should do next, by ride status. */
  taxiRideHint: Record<Exclude<TaxiRideStatus, 'accepted'>, string> & {
    acceptedFromTerminal: string;
    acceptedToTerminal: string;
    acceptedStretch: string;
    requestedStretch: string;
  };
  /** Messages for error codes whose meaning does not depend on the request. */
  errors: Partial<Record<ApiErrorCode, string>> & { INTERNAL_ERROR: string; network: string };
  reasons: Record<ApiErrorReason, string>;
}

const es: SharedMessages = {
  stopKind: { terminal: 'Terminal', stop: 'Parada', dock: 'Embarcadero' },
  serviceClass: {
    standard: 'Convencional',
    comfort: 'Confort',
    executive: 'Ejecutivo',
    premium: 'Premium',
    sleeper: 'Buscama',
  },
  vehicleAmenity: {
    air_conditioning: 'Aire acondicionado',
    wifi: 'Wi-Fi',
    water: 'Agua',
    bathroom: 'Baño',
    usb: 'Cargador USB',
    screens: 'Pantallas',
    blankets: 'Mantas',
    reclining_seats: 'Asientos reclinables',
    luggage_hold: 'Equipaje en bodega',
  },
  transportMode: { bus: 'Bus', car: 'Taxi', motorcycle: 'Moto', boat: 'Lancha' },
  organizationType: {
    bus_company: 'Empresa de autobuses',
    taxi_line: 'Línea de taxis',
    moto_line: 'Línea de mototaxis',
    terminal: 'Terminal',
    tourism_operator: 'Operador de turismo',
  },
  bookingStatus: {
    held: 'Apartada, pendiente de pago',
    confirmed: 'Confirmada',
    cancelled: 'Cancelada',
    expired: 'Vencida',
  },
  paymentMethod: {
    pago_movil: 'Pago móvil',
    bank_transfer: 'Transferencia bancaria',
    pix: 'PIX',
    usdt: 'USDT',
  },
  paymentStatus: {
    pending: 'Esperando el pago',
    reported: 'Verificando el pago',
    confirmed: 'Pagado',
    rejected: 'Pago no encontrado',
    cancelled: 'Anulado',
    refund_due: 'Por reembolsar',
    refunded: 'Reembolsado',
  },
  taxiDirection: { from_terminal: 'Desde el terminal', to_terminal: 'Hacia el terminal' },
  taxiRideStatus: {
    requested: 'Buscando taxi',
    accepted: 'Conductor asignado',
    in_progress: 'En camino',
    completed: 'Terminado',
    cancelled: 'Cancelado',
    expired: 'Sin taxi disponible',
  },
  taxiRideHint: {
    requested: 'Las líneas de taxi del terminal están viendo tu solicitud.',
    acceptedFromTerminal:
      'Tu taxi va a la parada de taxis del terminal. Verifica la placa antes de subir.',
    acceptedToTerminal:
      'Tu taxi va a buscarte a la dirección que indicaste. Verifica la placa antes de subir.',
    acceptedStretch:
      'Tu conductor va a buscarte a la dirección que indicaste. Verifica la placa antes de subir.',
    requestedStretch:
      'Las líneas que hacen este tramo ya ven tu solicitud y pueden tomarla desde ahora.',
    in_progress: 'Buen viaje. Paga la tarifa acordada al conductor.',
    completed: 'Viaje terminado.',
    cancelled: 'El viaje se canceló.',
    expired: 'Ningún taxi tomó la solicitud a tiempo. Puedes pedir otro.',
  },
  errors: {
    INVALID_CREDENTIALS: 'Correo o contraseña incorrectos.',
    SESSION_EXPIRED: 'Tu sesión expiró. Inicia sesión de nuevo.',
    UNAUTHORIZED: 'Inicia sesión para continuar.',
    FORBIDDEN: 'No tienes permiso para hacer esto.',
    NOT_FOUND: 'No encontramos lo que buscas.',
    OTP_INVALID: 'El código no es válido.',
    OTP_EXPIRED: 'El código expiró o hubo demasiados intentos. Pide uno nuevo.',
    RATE_LIMITED: 'Demasiados intentos. Espera un momento e inténtalo de nuevo.',
    SERVICE_UNAVAILABLE: 'El servicio no está disponible en este momento.',
    PAYLOAD_TOO_LARGE: 'El archivo es demasiado grande.',
    INTERNAL_ERROR: 'Ocurrió un error inesperado. Inténtalo de nuevo.',
    network: 'No pudimos conectar con el servidor. Revisa tu conexión.',
  },
  reasons: {
    SUPPORT_TOO_MANY_OPEN:
      'Ya tienes 5 solicitudes abiertas. Espera la respuesta o cierra alguna antes de enviar otra.',
    SUPPORT_AWAITING_REPLY:
      'Ya enviaste varios mensajes seguidos. Espera a que soporte te responda.',
    SUPPORT_NOT_YOUR_BOOKING:
      'Ese código de reserva no es de tu cuenta. Revísalo o déjalo en blanco.',
    SUPPORT_NOT_YOUR_ORGANIZATION: 'Esa empresa no es de tu cuenta.',
    EMAIL_TAKEN: 'Ya existe una cuenta con ese correo. Inicia sesión.',
    CONTACT_TAKEN: 'Ese correo o teléfono ya pertenece a otra cuenta.',
    WRONG_PASSWORD: 'La contraseña actual no es correcta.',
    CAPTCHA_REQUIRED: 'Confirma que eres una persona para seguir intentando.',
    MFA_REQUIRED: 'Falta el código de verificación en dos pasos.',
    MFA_ADMIN_FIRST:
      'Antes de exigirlo al personal, activa tu propia verificación en dos pasos (Mi cuenta → Seguridad); si no, te quedarías fuera.',
    MFA_SETUP_REQUIRED:
      'El personal de la plataforma debe activar la verificación en dos pasos (Mi cuenta → Seguridad) antes de seguir.',
    MFA_CODE_INVALID: 'Ese código no es correcto. Revísalo o usa un código de recuperación.',
    MFA_ALREADY_ENABLED: 'La verificación en dos pasos ya está activa.',
    MFA_NOT_ENABLED: 'La verificación en dos pasos no está activa.',
    MFA_NOT_STARTED:
      'Empieza de nuevo: escanea el código QR y escribe el código que muestra la app.',
    PASSKEY_INVALID:
      'No pudimos verificar esa llave de acceso. Inténtalo de nuevo o entra con un código.',
    PASSKEY_LIMIT: 'Ya tienes el máximo de llaves de acceso. Quita una para agregar otra.',
    PASSWORD_PWNED:
      'Esa contraseña aparece en filtraciones de datos conocidas. Elige otra que no uses en ningún sitio más.',
    NAME_LOCKED: 'Tu nombre y apellido no se pueden cambiar. Si hay un error, escribe a soporte.',
    RELOAD_AND_RETRY: 'Los datos cambiaron mientras tanto. Recarga e inténtalo de nuevo.',
    RIF_TAKEN: 'Ya hay una organización registrada con ese RIF.',
    ALREADY_MEMBER: 'Esa persona ya es miembro de la organización.',
    LAST_OWNER: 'La organización debe conservar al menos un dueño.',
    INVITATION_PENDING: 'Ya hay una invitación pendiente para esa persona.',
    ORGANIZATION_WRONG_STATUS: 'La organización no está en un estado que permita esa acción.',
    ORGANIZATION_DOCUMENTS_INCOMPLETE:
      'Faltan documentos de la organización por subir, aceptar o renovar. Revísalos antes de aprobarla.',
    ORGANIZATION_NOT_APPROVED: 'La organización debe estar aprobada para publicar rutas.',
    ORGANIZATION_NOT_ACTIVE:
      'La organización no está activa (en revisión, suspendida o rechazada): no puede operar viajes, ventas ni boletos.',
    MANAGE_ADMINS_OWNER_ONLY: 'Solo un dueño puede nombrar, cambiar o quitar administradores.',
    ORGANIZATION_TYPE_NOT_ALLOWED: 'Este tipo de organización no puede hacer eso.',
    TRANSPORT_MODE_NOT_ALLOWED: 'Tu organización no opera ese tipo de vehículo.',
    RIVER_TRANSPORT_DISABLED: 'El transporte fluvial aún no está activo en la plataforma.',
    SERVICE_NOT_ALLOWED: 'Las líneas de mototaxis solo publican rutas urbanas o suburbanas.',
    MOTORCYCLE_ONE_PASSENGER: 'Una moto lleva un solo pasajero y no usa mapa de puestos.',
    TRIP_PACK_NOT_FOR_SALE: 'Ese paquete ya no está a la venta.',
    TRIP_PACK_UNPAID_LIMIT:
      'Ya tienes paquetes esperando el pago: págalos o espera a que venzan antes de comprar otro.',
    TRIP_PACK_NOT_AWAITING_PAYMENT: 'Ese paquete ya no espera un pago.',
    TOURISM_DEPARTURE_CLOSED: 'Esta salida ya no está disponible.',
    TOURISM_PRICE_ON_REQUEST: 'Esta oferta se consulta por WhatsApp.',
    TOURISM_NOT_ENOUGH_SEATS: 'No quedan tantos cupos en esta salida.',
    TOURISM_BOOKING_NOT_CANCELLABLE: 'Esta reserva no se puede cancelar aquí.',
    TOURISM_BOOKING_NOT_AWAITING_PAYMENT: 'Esta reserva ya no espera un pago.',
    TOURISM_BOOKING_NOT_REFUNDABLE:
      'Solo se reembolsa una reserva pagada y que no tenga ya un reembolso.',
    TOURISM_REVIEW_NOT_ALLOWED:
      'Puedes opinar cuando la salida ya ocurrió y tu reserva fue pagada.',
    TOURISM_REVIEW_EXISTS: 'Ya opinaste sobre esta reserva.',
    TRIP_PACK_NOT_VALID_HERE:
      'Ese paquete no sirve para esta salida: revisa el tramo, el tipo de vehículo y la empresa.',
    TRIP_PACK_EXHAUSTED: 'Al paquete no le quedan viajes suficientes o vence antes de esta salida.',
    TRIP_PACK_TOO_MANY_BOOKINGS:
      'Ya tienes 4 reservas futuras con ese paquete. Usa o cancela alguna antes de reservar otra.',
    TRIP_PACK_ONE_PER_DEPARTURE: 'Ya tienes una reserva con ese paquete en esta salida.',
    MINOR_TOO_YOUNG_ALONE:
      'Un niño o niña menor de 12 años debe viajar con una persona adulta en la misma reserva.',
    MINOR_NEEDS_AUTHORIZATION:
      'Un menor de 12 a 17 años que viaja sin un adulto en la reserva necesita la autorización de su representante: márcala en la reserva.',
    TAXI_STRETCH_NOT_SERVED: 'Ninguna línea hace ese tramo bajo demanda en ese vehículo.',
    TAXI_NO_FARE: 'Tu línea no tiene tarifa para ese tramo en ese vehículo.',
    STOPS_OUTSIDE_ZONE: 'Las dos paradas deben ser de la misma zona.',
    APPLICATION_OPEN: 'Ya tienes una solicitud abierta.',
    APPLICATION_DUPLICATE:
      'Ya hay una solicitud con esa cédula o esa placa. Si es tuya, entra con tu cuenta.',
    APPLICATION_COOLDOWN:
      'Tu última solicitud fue rechazada hace poco. Podrás enviar otra pasados 7 días.',
    DOCUMENT_NOT_REQUIRED: 'Ese documento no se pide para esta solicitud.',
    DOCUMENT_EXPIRED: 'El documento ya está vencido. Sube una copia vigente.',
    DOCUMENTS_MISSING: 'Sube primero los documentos que faltan.',
    DOCUMENTS_EXPIRED_UPLOAD: 'Uno de tus documentos está vencido: sube uno vigente.',
    DOCUMENTS_REJECTED_REPLACE: 'Reemplaza los documentos rechazados antes de enviar.',
    DOCUMENT_NOT_RENEWABLE: 'Este documento no se renueva aquí.',
    RENEWAL_NEEDS_EXPIRY: 'Escribe la fecha de vencimiento de la copia nueva.',
    REVIEW_NEEDS_REASON: 'Explica el motivo para rechazar.',
    REVIEW_NEEDS_NOTES:
      'Escribe una nota para el solicitante: es obligatoria al rechazar o pedir cambios.',
    DOCUMENT_NOT_OF_APPLICATION:
      'Uno de los documentos no pertenece a esta solicitud. Recarga la página.',
    ACCEPT_ALL_DOCUMENTS: 'Acepta todos los documentos obligatorios antes de aprobar.',
    IDENTITY_NUMBER_INVALID: 'Escribe un número de documento de identidad válido.',
    APPLICANT_UNDERAGE: 'Los solicitantes deben ser mayores de 18 años.',
    PLATE_INVALID: 'Escribe una placa válida.',
    FILE_MISSING: 'Adjunta un archivo.',
    FILE_TYPE_INVALID: 'Sube un archivo JPG, PNG o PDF.',
    APPLICATION_LIMIT:
      'Ya enviaste 3 solicitudes rechazadas. Escríbenos a soporte para revisar tu caso.',
    ACCESS_CODE_PENDING: 'Esa cédula ya tiene un código sin usar. Anúlalo o espera a que venza.',
    DOCUMENT_EXCEPTION_NOT_ALLOWED: 'No se permite una excepción para ese documento.',
    DOCUMENT_EXCEPTION_TOO_LONG: 'La excepción pedida es más larga de lo que permite la regla.',
    DOCUMENT_EXCEPTION_EXISTS: 'Esta solicitud ya tuvo una excepción para ese documento.',
    DOCUMENT_EXCEPTION_UNNEEDED:
      'Ese documento ya está en la solicitud: no hace falta una excepción.',
    APPLICATION_UNDER_REVIEW: 'Tu solicitud está en revisión y no se puede cambiar ahora.',
    APPLICATION_WRONG_STATUS: 'La solicitud no está esperando revisión.',
    DRIVER_LEVELS_INVALID:
      'Revisa los niveles: el primero no pide nada y cada uno pide lo mismo o más que el anterior.',
    REVIEW_NOT_ALLOWED: 'Todavía no se puede reseñar este viaje.',
    REVIEW_ALREADY_SENT: 'Ya enviaste tu reseña de este viaje.',
    REVIEW_WINDOW_CLOSED: 'Ya pasó el plazo para reseñar este viaje.',
    ROAD_REPORT_NOT_ELIGIBLE:
      'Puedes reportar si estás viajando o viajaste en las últimas 48 horas con una reserva confirmada, o si trabajas en una empresa de transporte activa. Sí puedes confirmar reportes de otras personas.',
    ROAD_REPORT_ROUTE_NOT_TRAVELLED:
      'Elige una de las rutas en las que estás viajando o viajaste en las últimas 48 horas.',
    ROAD_REPORT_CONFIRM_NOT_ELIGIBLE:
      'Solo confirman quienes están viajando por esa ruta o viajaron por ella en las últimas 48 horas.',
    ROAD_REPORT_DAILY_LIMIT: 'Llegaste al máximo de reportes de hoy. Inténtalo mañana.',
    ROAD_REPORT_CLOSED: 'Este reporte ya no admite cambios.',
    COLLECTION_ALREADY_OWN: 'Tu empresa ya cobra con sus propias cuentas.',
    COLLECTION_REQUEST_PENDING: 'Ya tienes una solicitud en revisión. Espera la respuesta de VTP.',
    COLLECTION_REQUEST_NEEDS_ACCOUNT:
      'Antes de pedirlo, registra y activa al menos una cuenta de cobro de tu empresa.',
    COLLECTION_REQUEST_DECIDED: 'Esta solicitud ya fue respondida o cancelada.',
    STOP_NAME_TAKEN: 'Ya existe una parada con ese nombre en esa ciudad.',
    TOO_MANY_STOP_PROPOSALS:
      'Ya tienes varias localidades en revisión. Espera la respuesta de VTP antes de proponer otra.',
    STOP_PROPOSAL_DECIDED: 'Esta localidad ya fue respondida.',
    ZONE_NAME_TAKEN: 'Ya existe una zona con ese nombre o identificador.',
    ZONE_NOT_ACTIVE: 'Todavía no operamos en esa zona, o el servicio está pausado.',
    SERVICE_SUSPENDED:
      'Esta ruta no está funcionando por ahora. Mira el aviso de la línea e inténtalo más tarde.',
    PROBLEM_ALREADY_REPORTED: 'Ya reportaste un problema en esta reserva.',
    PROBLEM_TOO_EARLY: 'Podrás reportar un problema cuando salga el viaje.',
    PROBLEM_WINDOW_CLOSED: 'Ya pasó el plazo para reportar un problema en esta reserva.',
    PROBLEM_REMINDER_TOO_SOON:
      'A la empresa ya se le avisó hace poco. Vuelve a recordárselo pasadas 24 horas.',
    PROBLEM_FOLLOWUP_LIMIT:
      'Ya le escribiste a la empresa varias veces sobre este reporte. Espera su respuesta.',
    PROBLEM_FOLLOWUP_CLOSED:
      'Ya pasó el plazo para contestarle a la empresa. Escribe a soporte desde Ayuda.',
    ACCESS_CODE_NOT_FOR_DRIVER:
      'El código de acceso es solo para conductores: elige un conductor de esta empresa.',
    LIVE_MAP_OFF: 'Esta ruta no tiene mapa en tiempo real: la empresa lo activa en su portal.',
    ROUTE_PUBLISHED: 'Una ruta publicada no se elimina: desactívala.',
    ROUTE_GEOMETRY_INVALID:
      'El archivo no es un trazado válido: usa un GPX o GeoJSON con la línea de la ruta y puntos dentro de Venezuela.',
    ROUTE_WRONG_STATUS: 'La ruta no puede pasar a ese estado.',
    ROUTE_NEEDS_SCHEDULE: 'Agrega al menos un horario activo antes de publicar la ruta.',
    ROUTE_NEEDS_FARE: 'Fija la tarifa del origen al destino final antes de publicar la ruta.',
    TOO_MANY_SCHEDULES: 'Esta ruta ya tiene el máximo de horarios.',
    SCHEDULE_HAS_BOOKINGS: 'Este horario tiene reservas: pausarlo en vez de eliminarlo.',
    CLOSURE_HAS_BOOKINGS:
      'Ese día ya hay pasajeros con reserva. Cancela primero esa salida en Despacho (se les devuelve el dinero) y vuelve a marcar el día.',
    CLOSURE_EXISTS: 'Ese día ya está marcado sin servicio.',
    LAYOUT_IN_USE:
      'Hay horarios usando este mapa de puestos. Cámbialos a otro antes de eliminarlo.',
    VEHICLE_INSURANCE_EXPIRED:
      'La póliza RCV de este vehículo está vencida para la fecha del viaje. Cárgala en Vehículos o elige otra unidad.',
    VEHICLE_INSURANCE_MISSING:
      'El vehículo terrestre no tiene una póliza RCV registrada. Cárgala en Vehículos o elige otra unidad.',
    ACCOUNT_HAS_TRIPS:
      'Tienes viajes pagados o un taxi pendiente: cancélalos o espera a viajar antes de borrar la cuenta.',
    ACCOUNT_HAS_REFUNDS:
      'Tienes un pago en verificación o un reembolso por recibir: espera a que termine antes de borrar la cuenta.',
    ACCOUNT_OWNS_ORGANIZATION:
      'Eres el único dueño de una empresa: pasa la titularidad a otra persona antes de borrar la cuenta.',
    SEAT_TAKEN: 'Alguien acaba de apartar uno de esos puestos. Vuelve atrás y elige otro.',
    TRIP_ALREADY_CLOSED: 'Este viaje ya tiene su cierre de caja.',
    ADVANCE_NOT_AVAILABLE: 'Por ahora tu nivel no permite pedir un adelanto.',
    ADVANCE_OVER_LIMIT: 'El monto supera el límite de adelanto de tu nivel.',
    ADVANCE_ALREADY_OPEN:
      'Ya tienes un adelanto en curso. Termina de devolverlo antes de pedir otro.',
    ADVANCE_WRONG_STATE: 'Este adelanto ya cambió de estado. Recarga la pantalla.',
    ADVANCE_PAYMENT_EXCEEDS: 'El pago es mayor que lo que falta por devolver.',
    EXPENSE_COVER_NOTE_REQUIRED:
      'El monto o el tipo no coinciden con el gasto del conductor: escribe por qué (propina, pago parcial, error).',
    EXPENSE_COVER_CURRENCY:
      'El gasto de la empresa y el del conductor deben estar en la misma moneda para enlazarlos.',
    EXPENSE_COVER_UNAVAILABLE:
      'Ese gasto del conductor no se puede enlazar: no es de esta unidad o ya lo cubre otro gasto.',
    FIELD_DEVICE_ALREADY_DECIDED: 'Este teléfono ya tiene ese estado.',
    TRIP_NOT_DEPARTED: 'El viaje todavía no salió: marca la salida antes de cerrarlo.',
    TOO_MANY_HOLDS: 'Tienes reservas sin pagar. Págalas o cancélalas antes de apartar más puestos.',
    HOLD_COOLDOWN:
      'Dejaste vencer varias reservas sin pagar hoy. Espera unas horas para apartar más puestos, o paga al reservar.',
    DEPARTURES_EXIST: 'Ese día ya hay salidas: búscalas y reserva.',
    TOO_MANY_ALERTS: 'Ya esperas demasiadas búsquedas. Quita alguna para agregar otra.',
    DEPARTURE_NOT_BOOKABLE: 'Esta salida ya no se puede reservar.',
    DEPARTURE_NOT_CONFIRMED: 'El transportista todavía no confirmó esta salida.',
    DEPARTURE_ASSIGNMENT_REQUIRED:
      'La empresa debe asignar un vehículo y un conductor antes de confirmar.',
    BOOKING_NOT_AWAITING_PAYMENT: 'Esta reserva ya no está esperando el pago.',
    PAYMENT_METHOD_UNAVAILABLE: 'Ese método de pago no está disponible para esta reserva.',
    PAYMENT_UNDER_REVIEW: 'Estamos verificando el pago que reportaste; espera la respuesta.',
    OPERATION_NUMBER_USED: 'Ese número de operación ya se usó en otro pago. Revisa el comprobante.',
    CASH_RESERVATION_LIMIT:
      'Ya tienes 2 reservas para pagar en efectivo sin abordar. Aborda o cancela una para reservar otra.',
    CASH_SALE_IDEMPOTENCY_CONFLICT:
      'Ese identificador de venta offline ya se usó con datos distintos.',
    CASH_RESERVATION_BLOCKED:
      'No puedes reservar para pagar en efectivo por ahora porque no abordaste dos reservas. Paga por adelantado.',
    CASH_RESERVATION_TOO_LATE:
      'Faltan menos de 2 horas para la salida: para reservar esta salida paga por adelantado.',
    CASH_NEEDS_VERIFIED_PHONE:
      'Para reservar y pagar en efectivo verifica tu teléfono: el conductor debe poder avisarte. También puedes pagar por adelantado.',
    CASH_RESERVATION_TOO_MANY_SEATS:
      'En tu primera reserva en efectivo puedes apartar hasta 2 puestos. Paga por adelantado el resto o aborda este viaje y podrás más.',
    CANNOT_VERIFY_OWN_PAYMENT: 'No puedes verificar un pago hecho por ti.',
    PAYMENT_NOT_REPORTABLE: 'Este pago ya no se puede reportar.',
    PAYMENT_NOT_REPORTED: 'Este pago no está esperando verificación.',
    VEHICLE_PLATE_TAKEN: 'Ya tienes un vehículo con esa placa.',
    VEHICLE_INACTIVE: 'Ese vehículo está inactivo.',
    VEHICLE_CAPACITY_MISSING:
      'La lancha no tiene escrito cuántos pasajeros puede llevar. Complétalo en Vehículos o elige otra unidad.',
    VEHICLE_CAPACITY_EXCEEDED:
      'La salida tiene más puestos de los que la lancha puede llevar. Baja los puestos de la salida o elige otra lancha.',
    VEHICLE_LIFE_JACKETS_MISSING:
      'La lancha no tiene chalecos para todos los puestos de la salida. Actualiza los chalecos en Vehículos o elige otra lancha.',
    VEHICLE_BOAT_PAPERS_MISSING:
      'A la lancha le falta la matrícula o el certificado de navegabilidad. Cárgalos en Vehículos o elige otra lancha.',
    VEHICLE_BOAT_PAPERS_EXPIRED:
      'La matrícula o el certificado de navegabilidad de la lancha está vencido para la fecha del viaje. Actualízalo en Vehículos o elige otra lancha.',
    VEHICLE_BOAT_ONLY: 'La capacidad y los chalecos solo se registran en lanchas.',
    VEHICLE_UNAVAILABLE:
      'Ese vehículo está averiado o en mantenimiento. Márcalo disponible para asignarlo.',
    VEHICLE_LAYOUT_MISMATCH: 'Ese vehículo tiene otro mapa de puestos que esta salida.',
    VEHICLE_MODE_MISMATCH: 'Ese vehículo es de otro tipo (bus, taxi o moto) que esta ruta.',
    VEHICLE_BUSY: 'Ese vehículo ya está en otro viaje a esa hora.',
    DRIVER_OFFLINE: 'Conéctate (En línea) para tomar viajes.',
    DRIVER_DEBT_LIMIT:
      'Debes comisiones por encima del límite: págalas (Mis cobros) para volver a conectarte.',
    PAYOUT_NOT_PENDING: 'Ese pago ya no está pendiente.',
    SCHEDULED_SETTING_CLOSED: 'Ese cambio ya se aplicó o se canceló.',
    DEBT_REPORT_NOT_WAITING: 'Ese pago ya fue revisado: no se le puede adjuntar un comprobante.',
    DEBT_REPORT_PENDING: 'Ya reportaste un pago que estamos revisando: espera nuestra respuesta.',
    DRIVER_SUSPENDED:
      'Tu cuenta de conductor está suspendida por calificaciones bajas mientras VTP la revisa. Te escribiremos.',
    DRIVER_DOCUMENTS_EXPIRED:
      'Tu licencia o tu certificado médico vencieron: renuévalos en Conduce con VTP para volver a conectarte.',
    DRIVER_NO_LINE:
      'Para conectarte debes ser conductor de una línea de taxis o de mototaxis, o conducir con VTP.',
    VEHICLE_NOT_YOURS: 'En la línea de independientes solo puedes usar tu propio vehículo.',
    DEPARTURE_ALREADY_TAKEN: 'Otro conductor ya tomó esta salida.',
    DEPARTURE_NOT_OPEN: 'Esta salida ya no se puede tomar.',
    SCHEDULED_DEPARTURE_LIMIT:
      'Ya tienes el máximo de salidas programadas. Cancela una o espera a que salga.',
    SCHEDULED_DEPARTURE_NOT_ALLOWED:
      'Solo los conductores independientes pueden programar salidas.',
    NO_VEHICLE_FOR_ROUTE:
      'Necesitas un vehículo tuyo, activo y de este tipo para tomar esta salida.',
    INDEPENDENT_LINE_EXISTS: 'Ya existe la línea de independientes para ese tipo de vehículo.',
    INDEPENDENTS_NOT_AVAILABLE:
      'VTP todavía no recibe conductores con ese tipo de vehículo. Inténtalo más adelante.',
    INDEPENDENT_NEEDS_VEHICLE:
      'Para trabajar como independiente necesitas registrar tu vehículo con su carnet y su póliza.',
    DRIVER_BUSY: 'Ese conductor ya está en otro viaje a esa hora.',
    TRIP_CANCELLED: 'Esta salida está cancelada.',
    TAXI_TERMINAL_NOT_SERVED: 'Ninguna línea de taxi atiende ese terminal en este momento.',
    TAXI_RIDE_OPEN: 'Ya tienes un taxi en curso. Ábrelo para ver su estado.',
    TAXI_RIDE_TAKEN: 'Otro taxi tomó la solicitud, o ya venció.',
    TAXI_RIDE_NOT_CANCELLABLE: 'Este taxi ya no se puede cancelar.',
    TAXI_RIDE_NOT_RELEASABLE: 'Solo se puede liberar un viaje que aún no ha empezado.',
    DRIVER_RELEASE_COOLDOWN: 'Liberaste varios viajes ya aceptados. Espera un poco para tomar más.',
    TAXI_NO_SHOW_TOO_EARLY:
      'Aún es pronto para reportar que el pasajero no llegó. Espera los 10 minutos.',
    TAXI_RIDE_WRONG_STEP: 'El viaje cambió de estado. Actualiza la pantalla.',
    TAXI_PICKUP_CODE_WRONG: 'Ese no es el código del pasajero. Pídele que te lo muestre en su app.',
    TAXI_PICKUP_CODE_LOCKED:
      'Demasiados intentos con el código. Libera el viaje o pide ayuda a soporte.',
    TAXI_LINE_INACTIVE: 'La línea de taxi no está activa.',
    NOT_A_TAXI_LINE: 'Solo las líneas de taxi atienden solicitudes de taxi.',
    COLLECTION_EXCEEDS_DEBT:
      'El cobro es mayor que lo que la empresa le debe a la plataforma en esa moneda.',
    PAYOUT_EXCEEDS_BALANCE: 'El pago es mayor que el saldo de la empresa en esa moneda.',
    PAYOUT_ALREADY_VOIDED: 'Este pago a la empresa ya fue anulado.',
    EMPTY_SEATS_NOT_ALLOWED: 'Esta salida no permite pagar los puestos vacíos.',
    EMPTY_SEATS_NEED_PAYMENT:
      'Los puestos vacíos se pagan en línea: no se pueden reservar para pagar al abordar ni con un paquete de viajes.',
    EMPTY_SEATS_NONE_LEFT:
      'Ya no quedan puestos vacíos en esta salida: reserva los puestos normales.',
    EMPTY_SEATS_HOLD_PENDING:
      'Ya tienes un apartado de puestos vacíos sin pagar. Págalo o cancélalo antes de apartar otro.',
    FARES_CHANGED:
      'Otra persona cambió las tarifas mientras las editabas. Recarga la página para ver los cambios y vuelve a hacer los tuyos.',
    FARE_FAR_FROM_OFFICIAL:
      'Alguna tarifa se aparta más de 50 % de la tarifa oficial de su tramo. Revisa los montos (¿falta o sobra un cero?); si son correctos, marca la casilla para confirmarlos.',
    MOTORCYCLE_NOT_ALLOWED_HERE: 'En esta zona no hay mototaxis por tramo.',
    ANNOUNCEMENT_LIMIT: 'Ya tienes 3 anuncios activos. Cancela uno para anunciar otro.',
    PACK_ALREADY_EXTENDED:
      'A este paquete ya se le extendió la vigencia una vez; no se puede extender de nuevo.',
    PACK_NOT_EXTENDABLE:
      'Este paquete no se puede extender: debe estar activo (o haber vencido hace menos de 7 días) y tener viajes sin usar.',
    MOTORCYCLE_STRETCH_TOO_LONG:
      'Este tramo es demasiado largo para una moto en esta zona. Elige un carro.',
    RATE_CHANGE_TOO_BIG:
      'La tasa cambia demasiado de una vez (más de 50 %). Revisa que esté bien escrita; si el cambio es real, hazlo en dos pasos.',
    PAYOUT_CANNOT_APPROVE_OWN:
      'Quien registró el pago no puede aprobarlo: debe aprobarlo otra persona de finanzas.',
    PAYOUT_APPROVAL_NOT_NEEDED: 'Este pago no necesita aprobación.',
    PAYOUT_ALREADY_APPROVED: 'Ya aprobaste este pago, o ya tiene las aprobaciones necesarias.',
    PAYOUT_VOID_PENDING: 'Este pago ya tiene una anulación esperando aprobación.',
    PAYOUT_NO_VOID_REQUEST: 'Este pago no tiene una anulación pendiente.',
    PAYMENT_NOT_REFUND_DUE: 'Este pago no está pendiente de reembolso.',
    BOOKING_NOT_CANCELLABLE: 'Esta reserva ya no se puede cancelar: el viaje salió o ya abordaste.',
    BOOKING_NOT_CONFIRMED: 'Solo una reserva pagada tiene boletos para enviar.',
    BOOKING_SHARING_CLOSED: 'El viaje ya llegó a tu destino: compartir el boleto está cerrado.',
    TICKET_EMAIL_LIMIT:
      'Ya enviaste este boleto varias veces hoy. Inténtalo mañana o compártelo por WhatsApp.',
    EMAIL_UNAVAILABLE: 'El envío de correos no está disponible ahora. Compártelo por WhatsApp.',
    TRIP_TOO_EARLY:
      'Todavía es temprano: la salida se marca desde 2 horas antes de la hora programada.',
    TRIP_WRONG_STEP:
      'Ese paso no corresponde: primero se marca la salida y luego la llegada, una sola vez.',
    FISCAL_SETTINGS_INCOMPLETE:
      'Completa los datos fiscales (razón social, RIF y domicilio) antes de emitir.',
    BCV_RATE_MISSING: 'Falta la tasa BCV de esa fecha (o de un día anterior).',
    INVOICE_NOT_DRAFT: 'Este documento ya fue emitido o anulado.',
    INVOICE_ALREADY_VOIDED: 'Este documento ya fue anulado.',
    INVOICE_RELATED_NOT_ISSUED: 'Primero emite la factura que esta nota de crédito corrige.',
    INVOICE_NUMBER_TAKEN: 'Ya existe un documento con ese número o número de control.',
    PURCHASE_TAKEN: 'Esa factura de compra ya está registrada.',
    INVOICE_ALREADY_ISSUED: 'La factura ya fue emitida: no se puede cambiar a nombre de quién va.',
    ACCOUNT_REQUIRED:
      'Para esto necesitas crear tu cuenta (correo y contraseña). Tus viajes se conservan.',
    ACCOUNT_BLOCKED: 'Esta cuenta está bloqueada. Si crees que es un error, escribe a soporte.',
    TELEGRAM_DISABLED: 'Telegram todavía no está disponible.',
    TERMINAL_LINK_EXISTS: 'Esta línea ya tiene una solicitud o relación vigente con ese terminal.',
    TERMINAL_LINK_NOT_PENDING: 'Esta solicitud ya fue respondida o terminada.',
    NOT_A_TERMINAL: 'Esa organización no es un terminal activo.',
    VEHICLE_STICKER_REVOKED: 'Esta pegatina fue reemplazada: no se puede inspeccionar con ella.',
    INSPECTION_NEEDS_DETAIL: 'Indica qué problema encontraste (una opción o una nota).',
    INSPECTION_PHOTO_LIMIT: 'Una inspección lleva hasta 4 fotos.',
    REFERRALS_DISABLED: 'El programa de invitaciones no está activo por ahora.',
    REFERRAL_CODE_UNKNOWN: 'Ese código de invitación no existe. Revísalo con quien te lo dio.',
    REFERRAL_OWN_CODE: 'Ese es tu propio código: compártelo con otra persona.',
    REFERRAL_ALREADY_APPLIED: 'Ya usaste un código de invitación en esta cuenta.',
    REFERRAL_NOT_NEW: 'El código de invitación solo sirve antes de tu primera reserva pagada.',
    INSPECTION_PHOTO_CLOSED:
      'Ya pasó el tiempo para agregar fotos a esta inspección (30 minutos) o no la registraste tú.',
    INCIDENT_ALREADY_REVIEWED:
      'Esta incidencia ya fue revisada; la primera decisión es la que vale.',
    IDENTITY_NOT_APPROVED_FOR_CREDENTIAL:
      'Tu verificación de identidad aún no está aprobada, así que no puedes sacar la credencial.',
    ACCOUNT_NOT_BLOCKABLE:
      'Esta cuenta no se puede bloquear: es del personal, es la tuya o ya no existe.',
    ACCOUNT_NOT_EDITABLE:
      'Esta cuenta no se puede editar ni eliminar: es la tuya, es del personal (quítale el rol primero) o ya no existe.',
    PLATFORM_ROLE_LOCKED:
      'El rol de administración no se puede editar: siempre tiene todos los permisos.',
    ACCOUNT_CONTACT_REQUIRED: 'Una cuenta necesita al menos un correo o un teléfono.',
    PLATFORM_ROLE_NOT_ASSIGNABLE:
      'No puedes cambiar ese rol: la cuenta es la tuya, es un invitado, está bloqueada o fue borrada.',
    NOT_A_GUEST: 'Esta cuenta ya está registrada.',
  },
};

const en: SharedMessages = {
  stopKind: { terminal: 'Terminal', stop: 'Stop', dock: 'Dock' },
  serviceClass: {
    standard: 'Standard',
    comfort: 'Comfort',
    executive: 'Executive',
    premium: 'Premium',
    sleeper: 'Sleeper',
  },
  vehicleAmenity: {
    air_conditioning: 'Air conditioning',
    wifi: 'Wi-Fi',
    water: 'Drinking water',
    bathroom: 'Restroom',
    usb: 'USB charging',
    screens: 'Screens',
    blankets: 'Blankets',
    reclining_seats: 'Reclining seats',
    luggage_hold: 'Luggage hold',
  },
  transportMode: { bus: 'Bus', car: 'Taxi', motorcycle: 'Motorcycle', boat: 'Boat' },
  organizationType: {
    bus_company: 'Bus company',
    taxi_line: 'Taxi company',
    moto_line: 'Motorcycle taxi company',
    terminal: 'Terminal',
    tourism_operator: 'Tourism operator',
  },
  bookingStatus: {
    held: 'On hold, awaiting payment',
    confirmed: 'Confirmed',
    cancelled: 'Cancelled',
    expired: 'Expired',
  },
  paymentMethod: {
    pago_movil: 'Pago Móvil (Venezuelan mobile payment)',
    bank_transfer: 'Bank transfer (Venezuela)',
    pix: 'PIX',
    usdt: 'USDT',
  },
  paymentStatus: {
    pending: 'Awaiting payment',
    reported: 'Checking the payment',
    confirmed: 'Paid',
    rejected: 'Payment not found',
    cancelled: 'Voided',
    refund_due: 'To be refunded',
    refunded: 'Refunded',
  },
  taxiDirection: { from_terminal: 'From the terminal', to_terminal: 'To the terminal' },
  taxiRideStatus: {
    requested: 'Looking for a taxi',
    accepted: 'Driver assigned',
    in_progress: 'On the way',
    completed: 'Completed',
    cancelled: 'Cancelled',
    expired: 'No taxi available',
  },
  taxiRideHint: {
    requested: 'The taxi companies at the terminal can see your request.',
    acceptedFromTerminal:
      'Your taxi is heading to the terminal taxi stand. Check the plate before you get in.',
    acceptedToTerminal:
      'Your taxi is on its way to the address you gave. Check the plate before you get in.',
    acceptedStretch:
      'Your driver is on the way to the address you gave. Check the plate before you get in.',
    requestedStretch:
      'The lines that ride this stretch already see your request and can take it now.',
    in_progress: 'Have a good trip. Pay the agreed fare to the driver.',
    completed: 'Ride completed.',
    cancelled: 'The ride was cancelled.',
    expired: 'No taxi took your request in time. You can ask for another one.',
  },
  errors: {
    INVALID_CREDENTIALS: 'Wrong e-mail or password.',
    SESSION_EXPIRED: 'Your session expired. Please sign in again.',
    UNAUTHORIZED: 'Sign in to continue.',
    FORBIDDEN: 'You are not allowed to do this.',
    NOT_FOUND: 'We could not find what you are looking for.',
    OTP_INVALID: 'The code is not valid.',
    OTP_EXPIRED: 'The code expired or there were too many attempts. Ask for a new one.',
    RATE_LIMITED: 'Too many attempts. Wait a moment and try again.',
    SERVICE_UNAVAILABLE: 'The service is not available right now.',
    PAYLOAD_TOO_LARGE: 'The file is too large.',
    INTERNAL_ERROR: 'Something went wrong. Please try again.',
    network: 'We could not reach the server. Check your connection.',
  },
  reasons: {
    SUPPORT_TOO_MANY_OPEN:
      'You already have 5 open requests. Wait for an answer or close one before sending another.',
    SUPPORT_AWAITING_REPLY:
      'You already sent several messages in a row. Please wait for support to reply.',
    SUPPORT_NOT_YOUR_BOOKING:
      'That booking code is not on your account. Check it or leave it blank.',
    SUPPORT_NOT_YOUR_ORGANIZATION: 'That company is not on your account.',
    EMAIL_TAKEN: 'An account with that e-mail already exists. Sign in.',
    CONTACT_TAKEN: 'That e-mail or phone already belongs to another account.',
    WRONG_PASSWORD: 'The current password is not correct.',
    CAPTCHA_REQUIRED: 'Confirm you are a person to keep trying.',
    MFA_REQUIRED: 'The two-step verification code is missing.',
    MFA_ADMIN_FIRST:
      'Before requiring it of staff, turn on your own two-step verification (My account → Security); otherwise you would be locked out.',
    MFA_SETUP_REQUIRED:
      'Platform staff must turn on two-step verification (My account → Security) before continuing.',
    MFA_CODE_INVALID: 'That code is not correct. Check it or use a recovery code.',
    MFA_ALREADY_ENABLED: 'Two-step verification is already on.',
    MFA_NOT_ENABLED: 'Two-step verification is not on.',
    MFA_NOT_STARTED: 'Start again: scan the QR code and type the code the app shows.',
    PASSKEY_INVALID: 'We could not verify that passkey. Try again or sign in with a code.',
    PASSKEY_LIMIT: 'You already have the maximum number of passkeys. Remove one to add another.',
    PASSWORD_PWNED:
      'That password appears in known data breaches. Choose another one you do not use anywhere else.',
    NAME_LOCKED: 'Your name cannot be changed. If it is wrong, contact support.',
    RELOAD_AND_RETRY: 'The data changed in the meantime. Reload and try again.',
    RIF_TAKEN: 'An organization with that RIF is already registered.',
    ALREADY_MEMBER: 'That person is already a member of the organization.',
    LAST_OWNER: 'The organization must keep at least one owner.',
    INVITATION_PENDING: 'That person already has a pending invitation.',
    ORGANIZATION_WRONG_STATUS: 'The organization is not in a state that allows that.',
    ORGANIZATION_DOCUMENTS_INCOMPLETE:
      'The organization still has documents to upload, accept or renew. Check them before approving it.',
    ORGANIZATION_NOT_APPROVED: 'The organization must be approved to publish routes.',
    ORGANIZATION_NOT_ACTIVE:
      'The organization is not active (in review, suspended or rejected): it cannot run trips, sales or tickets.',
    MANAGE_ADMINS_OWNER_ONLY: 'Only an owner can appoint, change or remove administrators.',
    ORGANIZATION_TYPE_NOT_ALLOWED: 'This kind of organization cannot do that.',
    TRANSPORT_MODE_NOT_ALLOWED: 'Your organization does not run that kind of vehicle.',
    RIVER_TRANSPORT_DISABLED: 'River transport is not active on the platform yet.',
    SERVICE_NOT_ALLOWED: 'Motorcycle taxi lines only publish urban or suburban routes.',
    MOTORCYCLE_ONE_PASSENGER: 'A motorcycle carries a single passenger and has no seat map.',
    TRIP_PACK_NOT_FOR_SALE: 'That trip pack is no longer for sale.',
    TRIP_PACK_UNPAID_LIMIT:
      'You already have trip packs waiting for payment: pay them or let them lapse before buying another.',
    TRIP_PACK_NOT_AWAITING_PAYMENT: 'That trip pack is no longer waiting for a payment.',
    TOURISM_DEPARTURE_CLOSED: 'This departure is no longer available.',
    TOURISM_PRICE_ON_REQUEST: 'This offer is booked by asking on WhatsApp.',
    TOURISM_NOT_ENOUGH_SEATS: 'There are not that many seats left on this departure.',
    TOURISM_BOOKING_NOT_CANCELLABLE: 'This booking cannot be cancelled here.',
    TOURISM_BOOKING_NOT_AWAITING_PAYMENT: 'This booking is no longer waiting for a payment.',
    TOURISM_BOOKING_NOT_REFUNDABLE: 'Only a paid booking with no earlier refund can be refunded.',
    TOURISM_REVIEW_NOT_ALLOWED:
      'You can review once the departure has happened and your booking is paid.',
    TOURISM_REVIEW_EXISTS: 'You already reviewed this booking.',
    TRIP_PACK_NOT_VALID_HERE:
      'That trip pack does not cover this departure: check the stretch, the vehicle and the company.',
    TRIP_PACK_EXHAUSTED:
      'The trip pack does not have enough trips left or expires before this departure.',
    TRIP_PACK_TOO_MANY_BOOKINGS:
      'You already have 4 upcoming bookings with that trip pack. Use or cancel one first.',
    TRIP_PACK_ONE_PER_DEPARTURE:
      'You already have a booking with that trip pack on this departure.',
    MINOR_TOO_YOUNG_ALONE: 'A child under 12 must travel with an adult in the same booking.',
    MINOR_NEEDS_AUTHORIZATION:
      'A minor aged 12 to 17 travelling without an adult in the booking needs their guardian’s authorization: tick it in the booking.',
    TAXI_STRETCH_NOT_SERVED: 'No line rides that stretch on demand with that vehicle.',
    TAXI_NO_FARE: 'Your line has no fare for that stretch and vehicle.',
    STOPS_OUTSIDE_ZONE: 'Both stops must belong to the same zone.',
    APPLICATION_OPEN: 'You already have an open application.',
    APPLICATION_DUPLICATE:
      'There is already an application with that ID number or plate. If it is yours, sign in with your account.',
    APPLICATION_COOLDOWN:
      'Your last application was rejected recently. You can send another after 7 days.',
    DOCUMENT_NOT_REQUIRED: 'That document is not required for this application.',
    DOCUMENT_EXPIRED: 'The document has already expired. Upload a current copy.',
    DOCUMENTS_MISSING: 'Upload the missing documents first.',
    DOCUMENTS_EXPIRED_UPLOAD: 'One of your documents has expired: upload a current one.',
    DOCUMENTS_REJECTED_REPLACE: 'Replace the rejected documents before submitting.',
    DOCUMENT_NOT_RENEWABLE: 'This document is not renewed here.',
    RENEWAL_NEEDS_EXPIRY: 'Enter the expiry date of the new copy.',
    REVIEW_NEEDS_REASON: 'Explain the reason for rejecting.',
    REVIEW_NEEDS_NOTES:
      'Write a note for the applicant: it is required when rejecting or asking for changes.',
    DOCUMENT_NOT_OF_APPLICATION:
      'One of the documents does not belong to this application. Reload the page.',
    ACCEPT_ALL_DOCUMENTS: 'Accept every required document before approving.',
    IDENTITY_NUMBER_INVALID: 'Enter a valid identity document number.',
    APPLICANT_UNDERAGE: 'Applicants must be at least 18 years old.',
    PLATE_INVALID: 'Enter a valid plate.',
    FILE_MISSING: 'Attach a file.',
    FILE_TYPE_INVALID: 'Upload a JPG, PNG or PDF file.',
    APPLICATION_LIMIT:
      'You already sent 3 rejected applications. Contact support to review your case.',
    ACCESS_CODE_PENDING:
      'That ID number already has an unused code. Revoke it or wait for it to expire.',
    DOCUMENT_EXCEPTION_NOT_ALLOWED: 'An exception is not allowed for that document.',
    DOCUMENT_EXCEPTION_TOO_LONG: 'The exception asked is longer than the rule allows.',
    DOCUMENT_EXCEPTION_EXISTS: 'This application already had an exception for that document.',
    DOCUMENT_EXCEPTION_UNNEEDED:
      'That document is already in the application: no exception is needed.',
    APPLICATION_UNDER_REVIEW: 'Your application is under review and cannot be changed now.',
    APPLICATION_WRONG_STATUS: 'The application is not waiting for review.',
    DRIVER_LEVELS_INVALID:
      'Check the levels: the first asks for nothing and each one asks for the same or more than the one before.',
    REVIEW_NOT_ALLOWED: 'This trip cannot be reviewed yet.',
    REVIEW_ALREADY_SENT: 'You already sent your review of this trip.',
    REVIEW_WINDOW_CLOSED: 'The time to review this trip has passed.',
    ROAD_REPORT_NOT_ELIGIBLE:
      'You can report if you are travelling or travelled in the last 48 hours with a confirmed booking, or if you work for an active transport company. You can still confirm other reports.',
    ROAD_REPORT_ROUTE_NOT_TRAVELLED:
      'Choose one of the routes you are travelling on or travelled in the last 48 hours.',
    ROAD_REPORT_CONFIRM_NOT_ELIGIBLE:
      'Only people travelling on that route, or who travelled on it in the last 48 hours, can confirm.',
    ROAD_REPORT_DAILY_LIMIT: "You reached today's report limit. Try again tomorrow.",
    ROAD_REPORT_CLOSED: 'This report can no longer be changed.',
    COLLECTION_ALREADY_OWN: 'Your company already collects with its own accounts.',
    COLLECTION_REQUEST_PENDING: 'You already have a request under review. Wait for the answer.',
    COLLECTION_REQUEST_NEEDS_ACCOUNT:
      'Before asking, add and activate at least one collection account for your company.',
    COLLECTION_REQUEST_DECIDED: 'This request was already answered or cancelled.',
    STOP_NAME_TAKEN: 'A stop with that name already exists in that city.',
    TOO_MANY_STOP_PROPOSALS:
      'You already have several localities under review. Wait for VTP’s answer before proposing another.',
    STOP_PROPOSAL_DECIDED: 'This locality was already answered.',
    ZONE_NAME_TAKEN: 'A zone with that name or identifier already exists.',
    ZONE_NOT_ACTIVE: 'We do not operate in that area yet, or service is paused.',
    SERVICE_SUSPENDED:
      "This route is not running right now. See the line's notice and try again later.",
    PROBLEM_ALREADY_REPORTED: 'You already reported a problem on this booking.',
    PROBLEM_TOO_EARLY: 'You can report a problem once the trip departs.',
    PROBLEM_WINDOW_CLOSED: 'The time to report a problem on this booking has passed.',
    PROBLEM_REMINDER_TOO_SOON:
      'The company was notified recently. Remind them again after 24 hours.',
    PROBLEM_FOLLOWUP_LIMIT:
      'You already wrote to the company several times about this report. Wait for its answer.',
    PROBLEM_FOLLOWUP_CLOSED:
      'The time to answer the company has passed. Write to support from Help.',
    ACCESS_CODE_NOT_FOR_DRIVER:
      'An access code is only for drivers: choose a driver of this company.',
    LIVE_MAP_OFF: 'This route has no live map: the company turns it on in its portal.',
    ROUTE_PUBLISHED: 'A published route is not deleted: deactivate it.',
    ROUTE_GEOMETRY_INVALID:
      'The file is not a valid track: use a GPX or GeoJSON with the route line and points inside Venezuela.',
    ROUTE_WRONG_STATUS: 'The route cannot change to that status.',
    ROUTE_NEEDS_SCHEDULE: 'Add at least one active schedule before publishing the route.',
    ROUTE_NEEDS_FARE: 'Set the fare from the origin to the final destination before publishing.',
    TOO_MANY_SCHEDULES: 'This route already has the maximum number of schedules.',
    SCHEDULE_HAS_BOOKINGS: 'This schedule has bookings: pause it instead of deleting it.',
    CLOSURE_HAS_BOOKINGS:
      'Passengers already have bookings that day. Cancel that departure in Dispatch first (they are refunded), then mark the day again.',
    CLOSURE_EXISTS: 'That day is already marked as no service.',
    LAYOUT_IN_USE: 'Schedules use this seat map. Move them to another one before deleting it.',
    VEHICLE_INSURANCE_EXPIRED:
      "This vehicle's RCV liability policy is expired on the trip date. Update it under Vehicles or choose another vehicle.",
    VEHICLE_INSURANCE_MISSING:
      'This road vehicle has no registered RCV liability policy. Add it under Vehicles or choose another vehicle.',
    ACCOUNT_HAS_TRIPS:
      'You have paid trips or a pending taxi: cancel them or travel first, then delete the account.',
    ACCOUNT_HAS_REFUNDS:
      'You have a payment being checked or a refund on its way: wait until it finishes to delete the account.',
    ACCOUNT_OWNS_ORGANIZATION:
      'You are the only owner of a company: hand ownership to someone else before deleting the account.',
    SEAT_TAKEN: 'Someone just held one of those seats. Go back and choose another.',
    TRIP_ALREADY_CLOSED: 'This trip already has its cash closing.',
    ADVANCE_NOT_AVAILABLE: 'Your level does not allow asking for an advance right now.',
    ADVANCE_OVER_LIMIT: 'The amount is above your level’s advance limit.',
    ADVANCE_ALREADY_OPEN:
      'You already have an advance in progress. Finish repaying it before asking for another.',
    ADVANCE_WRONG_STATE: 'This advance already changed state. Reload the screen.',
    ADVANCE_PAYMENT_EXCEEDS: 'The payment is larger than what is left to repay.',
    EXPENSE_COVER_NOTE_REQUIRED:
      'The amount or the kind differs from the driver’s cost: write why (tip, partial payment, mistake).',
    EXPENSE_COVER_CURRENCY:
      'The company cost and the driver’s cost must be in the same currency to link them.',
    EXPENSE_COVER_UNAVAILABLE:
      'That driver cost cannot be linked: it is not from this vehicle or another cost already covers it.',
    FIELD_DEVICE_ALREADY_DECIDED: 'This phone already has that status.',
    TRIP_NOT_DEPARTED: 'The trip has not left yet: mark the departure before closing it.',
    TOO_MANY_HOLDS: 'You have unpaid bookings. Pay or cancel them before holding more seats.',
    HOLD_COOLDOWN:
      'Several of your unpaid bookings expired today. Wait a few hours to hold more seats, or pay as you book.',
    DEPARTURES_EXIST: 'There are departures that day: search them and book.',
    TOO_MANY_ALERTS: 'You are already waiting for too many searches. Remove one to add another.',
    DEPARTURE_NOT_BOOKABLE: 'This departure can no longer be booked.',
    DEPARTURE_NOT_CONFIRMED: 'The carrier has not confirmed this departure yet.',
    DEPARTURE_ASSIGNMENT_REQUIRED:
      'The operator must assign a vehicle and driver before confirming.',
    BOOKING_NOT_AWAITING_PAYMENT: 'This booking is no longer waiting for payment.',
    PAYMENT_METHOD_UNAVAILABLE: 'That payment method is not available for this booking.',
    PAYMENT_UNDER_REVIEW: 'We are checking the payment you reported; please wait for the answer.',
    OPERATION_NUMBER_USED:
      'That operation number was already used for another payment. Check your receipt.',
    CASH_RESERVATION_LIMIT:
      'You already have 2 cash reservations you have not boarded. Board or cancel one to reserve another.',
    CASH_SALE_IDEMPOTENCY_CONFLICT:
      'This offline sale ID was already used with different sale details.',
    CASH_RESERVATION_BLOCKED:
      'You cannot reserve to pay in cash for now because you did not board two reservations. Pay in advance.',
    CASH_RESERVATION_TOO_LATE: 'The departure is in less than 2 hours: pay in advance to book it.',
    CASH_NEEDS_VERIFIED_PHONE:
      'To reserve and pay in cash, verify your phone: the driver must be able to reach you. You can also pay in advance.',
    CASH_RESERVATION_TOO_MANY_SEATS:
      'Your first cash reservation can hold up to 2 seats. Pay the rest in advance, or board this trip to unlock more.',
    CANNOT_VERIFY_OWN_PAYMENT: 'You cannot verify a payment you made yourself.',
    PAYMENT_NOT_REPORTABLE: 'This payment can no longer be reported.',
    PAYMENT_NOT_REPORTED: 'This payment is not waiting for verification.',
    VEHICLE_PLATE_TAKEN: 'You already have a vehicle with that plate.',
    VEHICLE_INACTIVE: 'That vehicle is inactive.',
    VEHICLE_CAPACITY_MISSING:
      'The boat has no passenger capacity written down. Fill it in under Vehicles or choose another vehicle.',
    VEHICLE_CAPACITY_EXCEEDED:
      'The departure has more seats than the boat may carry. Lower the departure seats or choose another boat.',
    VEHICLE_LIFE_JACKETS_MISSING:
      'The boat does not have life jackets for every seat of the departure. Update the life jackets under Vehicles or choose another boat.',
    VEHICLE_BOAT_PAPERS_MISSING:
      'The boat is missing its registration or navigability certificate. Add them under Vehicles or choose another boat.',
    VEHICLE_BOAT_PAPERS_EXPIRED:
      "The boat's registration or navigability certificate is expired on the trip date. Update it under Vehicles or choose another boat.",
    VEHICLE_BOAT_ONLY: 'Capacity and life jackets are only recorded for boats.',
    VEHICLE_UNAVAILABLE:
      'That vehicle is broken down or in maintenance. Mark it available to assign it.',
    VEHICLE_LAYOUT_MISMATCH: 'That vehicle has a different seat map than this departure.',
    VEHICLE_MODE_MISMATCH:
      'That vehicle is of a different kind (bus, taxi or motorcycle) than this route.',
    VEHICLE_BUSY: 'That vehicle is already on another trip at that time.',
    DRIVER_OFFLINE: 'Go online to take rides.',
    DRIVER_DEBT_LIMIT:
      'You owe commissions above the limit: pay them (My earnings) to go online again.',
    PAYOUT_NOT_PENDING: 'That payout is no longer pending.',
    SCHEDULED_SETTING_CLOSED: 'That change already applied or was cancelled.',
    DEBT_REPORT_NOT_WAITING:
      'That payment was already reviewed: a proof can no longer be attached.',
    DEBT_REPORT_PENDING: 'You already reported a payment we are checking: wait for our answer.',
    DRIVER_SUSPENDED:
      'Your driver account is suspended for low ratings while VTP reviews it. We will contact you.',
    DRIVER_DOCUMENTS_EXPIRED:
      'Your licence or medical certificate expired: renew them in Drive with VTP to go online again.',
    DRIVER_NO_LINE: 'To go online you must drive for a taxi or motorcycle line, or drive with VTP.',
    VEHICLE_NOT_YOURS: 'On the independent drivers line you can only use your own vehicle.',
    DEPARTURE_ALREADY_TAKEN: 'Another driver already took this departure.',
    DEPARTURE_NOT_OPEN: 'This departure can no longer be taken.',
    SCHEDULED_DEPARTURE_LIMIT:
      'You already have the maximum of scheduled departures. Cancel one or wait for it to leave.',
    SCHEDULED_DEPARTURE_NOT_ALLOWED: 'Only independent drivers can schedule departures.',
    NO_VEHICLE_FOR_ROUTE: 'You need your own active vehicle of this kind to take this departure.',
    INDEPENDENT_LINE_EXISTS:
      'There is already an independent drivers line for that kind of vehicle.',
    INDEPENDENTS_NOT_AVAILABLE:
      'VTP is not taking drivers with that kind of vehicle yet. Please try again later.',
    INDEPENDENT_NEEDS_VEHICLE:
      'To work as an independent driver, register your vehicle with its registration and insurance.',
    DRIVER_BUSY: 'That driver is already on another trip at that time.',
    TRIP_CANCELLED: 'This departure is cancelled.',
    TAXI_TERMINAL_NOT_SERVED: 'No taxi company serves that terminal right now.',
    TAXI_RIDE_OPEN: 'You already have a taxi on the way. Open it to see its status.',
    TAXI_RIDE_TAKEN: 'Another taxi took the request, or it expired.',
    TAXI_RIDE_NOT_CANCELLABLE: 'This taxi can no longer be cancelled.',
    TAXI_RIDE_NOT_RELEASABLE: 'Only a ride that has not started can be released.',
    DRIVER_RELEASE_COOLDOWN:
      'You gave back several accepted rides. Wait a while before taking more.',
    TAXI_NO_SHOW_TOO_EARLY: 'It is too early to report a no-show. Wait the 10 minutes.',
    TAXI_RIDE_WRONG_STEP: 'The ride changed. Refresh the screen.',
    TAXI_PICKUP_CODE_WRONG: "That is not the passenger's code. Ask them to show it in their app.",
    TAXI_PICKUP_CODE_LOCKED: 'Too many tries with the code. Release the ride or contact support.',
    TAXI_LINE_INACTIVE: 'The taxi company is not active.',
    NOT_A_TAXI_LINE: 'Only taxi companies take taxi requests.',
    COLLECTION_EXCEEDS_DEBT:
      'The amount is larger than what the company owes the platform in that currency.',
    PAYOUT_EXCEEDS_BALANCE: "The payout is larger than the company's balance in that currency.",
    PAYOUT_ALREADY_VOIDED: 'This payout was already voided.',
    EMPTY_SEATS_NOT_ALLOWED: 'This departure does not allow paying for the empty seats.',
    EMPTY_SEATS_NEED_PAYMENT:
      'Empty seats are paid online: they cannot be reserved to pay on boarding or with a trip pack.',
    EMPTY_SEATS_NONE_LEFT: 'No empty seats are left on this departure: book the regular seats.',
    EMPTY_SEATS_HOLD_PENDING:
      'You already have an unpaid empty-seats hold. Pay or cancel it before holding another.',
    FARES_CHANGED:
      'Someone else changed the fares while you were editing. Reload the page to see the changes and redo yours.',
    FARE_FAR_FROM_OFFICIAL:
      'A fare is more than 50 % away from the official fare of its stretch. Check the amounts (an extra or missing zero?); if they are right, tick the box to confirm them.',
    MOTORCYCLE_NOT_ALLOWED_HERE: 'There are no motorcycle taxis by stretch in this zone.',
    ANNOUNCEMENT_LIMIT: 'You already have 3 active announcements. Cancel one to announce another.',
    PACK_ALREADY_EXTENDED: 'This pack was already extended once; it cannot be extended again.',
    PACK_NOT_EXTENDABLE:
      'This pack cannot be extended: it must be active (or have expired less than 7 days ago) and have unused trips.',
    MOTORCYCLE_STRETCH_TOO_LONG:
      'This stretch is too long for a motorcycle in this zone. Choose a car.',
    RATE_CHANGE_TOO_BIG:
      'The rate changes too much at once (over 50 %). Check it is typed correctly; if the change is real, do it in two steps.',
    PAYOUT_CANNOT_APPROVE_OWN:
      'The person who recorded the payout cannot approve it: another finance person must.',
    PAYOUT_APPROVAL_NOT_NEEDED: 'This payout does not need approval.',
    PAYOUT_ALREADY_APPROVED:
      'You already approved this payout, or it already has the approvals it needs.',
    PAYOUT_VOID_PENDING: 'This payout already has a void request waiting for approval.',
    PAYOUT_NO_VOID_REQUEST: 'This payout has no void request pending.',
    PAYMENT_NOT_REFUND_DUE: 'This payment is not awaiting a refund.',
    BOOKING_NOT_CANCELLABLE:
      'This booking can no longer be cancelled: the bus left or you boarded.',
    BOOKING_NOT_CONFIRMED: 'Only a paid booking has tickets to send.',
    BOOKING_SHARING_CLOSED: 'The trip has reached your destination; ticket sharing is closed.',
    TICKET_EMAIL_LIMIT:
      'You already sent this ticket several times today. Try again tomorrow or share it on WhatsApp.',
    EMAIL_UNAVAILABLE: 'E-mail sending is not available right now. Share it on WhatsApp.',
    TRIP_TOO_EARLY:
      'Too early: the departure can be marked from 2 hours before the scheduled time.',
    TRIP_WRONG_STEP:
      'That step does not apply: mark the departure first, then the arrival, once each.',
    FISCAL_SETTINGS_INCOMPLETE:
      'Fill in the fiscal details (legal name, RIF and address) before issuing.',
    BCV_RATE_MISSING: 'The BCV rate for that date (or an earlier day) is missing.',
    INVOICE_NOT_DRAFT: 'This document was already issued or voided.',
    INVOICE_ALREADY_VOIDED: 'This document was already voided.',
    INVOICE_RELATED_NOT_ISSUED: 'Issue the invoice this credit note corrects first.',
    INVOICE_NUMBER_TAKEN: 'A document with that number or control number already exists.',
    PURCHASE_TAKEN: 'That purchase invoice is already recorded.',
    INVOICE_ALREADY_ISSUED: 'The invoice was already issued: its name can no longer change.',
    ACCOUNT_REQUIRED:
      'For this you need to create your account (e-mail and password). Your trips are kept.',
    ACCOUNT_BLOCKED: 'This account is blocked. If you think it is a mistake, write to support.',
    TELEGRAM_DISABLED: 'Telegram is not available yet.',
    TERMINAL_LINK_EXISTS: 'This line already has an open request or link with that terminal.',
    TERMINAL_LINK_NOT_PENDING: 'This request was already answered or ended.',
    NOT_A_TERMINAL: 'That organization is not an active terminal.',
    VEHICLE_STICKER_REVOKED: 'This sticker was replaced: it cannot be used to inspect.',
    INSPECTION_NEEDS_DETAIL: 'Say what problem you found (an option or a note).',
    INSPECTION_PHOTO_LIMIT: 'An inspection takes up to 4 photos.',
    REFERRALS_DISABLED: 'The invitation program is not active right now.',
    REFERRAL_CODE_UNKNOWN:
      'That invitation code does not exist. Check it with the person who gave it to you.',
    REFERRAL_OWN_CODE: 'That is your own code: share it with someone else.',
    REFERRAL_ALREADY_APPLIED: 'You already used an invitation code on this account.',
    REFERRAL_NOT_NEW: 'An invitation code only works before your first paid booking.',
    INSPECTION_PHOTO_CLOSED:
      'The time to add photos to this inspection (30 minutes) has passed, or you did not record it.',
    INCIDENT_ALREADY_REVIEWED: 'This incident was already reviewed; the first decision stands.',
    IDENTITY_NOT_APPROVED_FOR_CREDENTIAL:
      'Your identity check is not approved yet, so you cannot get the credential.',
    ACCOUNT_NOT_BLOCKABLE:
      'This account cannot be blocked: it belongs to staff, it is yours, or it no longer exists.',
    ACCOUNT_NOT_EDITABLE:
      'This account cannot be edited or deleted: it is yours, it belongs to staff (remove the role first) or it no longer exists.',
    PLATFORM_ROLE_LOCKED: 'The admin role cannot be edited: it always has every permission.',
    ACCOUNT_CONTACT_REQUIRED: 'An account needs at least an e-mail or a phone.',
    PLATFORM_ROLE_NOT_ASSIGNABLE:
      'You cannot change that role: the account is yours, a guest, blocked or deleted.',
    NOT_A_GUEST: 'This account is already registered.',
  },
};

const ptBR: SharedMessages = {
  stopKind: { terminal: 'Terminal', stop: 'Parada', dock: 'Embarcadouro' },
  serviceClass: {
    standard: 'Convencional',
    comfort: 'Conforto',
    executive: 'Executivo',
    premium: 'Premium',
    sleeper: 'Leito',
  },
  vehicleAmenity: {
    air_conditioning: 'Ar-condicionado',
    wifi: 'Wi-Fi',
    water: 'Água',
    bathroom: 'Banheiro',
    usb: 'Carregador USB',
    screens: 'Telas',
    blankets: 'Cobertores',
    reclining_seats: 'Poltronas reclináveis',
    luggage_hold: 'Bagageiro',
  },
  transportMode: { bus: 'Ônibus', car: 'Táxi', motorcycle: 'Moto', boat: 'Lancha' },
  organizationType: {
    bus_company: 'Empresa de ônibus',
    taxi_line: 'Cooperativa de táxi',
    moto_line: 'Cooperativa de mototáxi',
    terminal: 'Terminal',
    tourism_operator: 'Operador de turismo',
  },
  bookingStatus: {
    held: 'Reservada, aguardando pagamento',
    confirmed: 'Confirmada',
    cancelled: 'Cancelada',
    expired: 'Expirada',
  },
  paymentMethod: {
    pago_movil: 'Pago Móvil (pagamento móvel venezuelano)',
    bank_transfer: 'Transferência bancária (Venezuela)',
    pix: 'PIX',
    usdt: 'USDT',
  },
  paymentStatus: {
    pending: 'Aguardando pagamento',
    reported: 'Verificando o pagamento',
    confirmed: 'Pago',
    rejected: 'Pagamento não encontrado',
    cancelled: 'Anulado',
    refund_due: 'A reembolsar',
    refunded: 'Reembolsado',
  },
  taxiDirection: { from_terminal: 'Saindo do terminal', to_terminal: 'Indo para o terminal' },
  taxiRideStatus: {
    requested: 'Procurando táxi',
    accepted: 'Motorista a caminho',
    in_progress: 'Em viagem',
    completed: 'Concluída',
    cancelled: 'Cancelada',
    expired: 'Nenhum táxi disponível',
  },
  taxiRideHint: {
    requested: 'As cooperativas de táxi do terminal estão vendo o seu pedido.',
    acceptedFromTerminal:
      'Seu táxi está indo para o ponto de táxi do terminal. Confira a placa antes de entrar.',
    acceptedToTerminal:
      'Seu táxi está indo buscar você no endereço informado. Confira a placa antes de entrar.',
    acceptedStretch:
      'Seu motorista está indo buscar você no endereço informado. Confira a placa antes de entrar.',
    requestedStretch: 'As linhas que fazem este trecho já veem seu pedido e podem aceitá-lo agora.',
    in_progress: 'Boa viagem. Pague a tarifa combinada ao motorista.',
    completed: 'Viagem concluída.',
    cancelled: 'A viagem foi cancelada.',
    expired: 'Nenhum táxi aceitou o pedido a tempo. Você pode pedir outro.',
  },
  errors: {
    INVALID_CREDENTIALS: 'E-mail ou senha incorretos.',
    SESSION_EXPIRED: 'Sua sessão expirou. Entre novamente.',
    UNAUTHORIZED: 'Entre para continuar.',
    FORBIDDEN: 'Você não tem permissão para fazer isso.',
    NOT_FOUND: 'Não encontramos o que você procura.',
    OTP_INVALID: 'O código não é válido.',
    OTP_EXPIRED: 'O código expirou ou houve tentativas demais. Peça um novo.',
    RATE_LIMITED: 'Tentativas demais. Aguarde um momento e tente novamente.',
    SERVICE_UNAVAILABLE: 'O serviço não está disponível no momento.',
    PAYLOAD_TOO_LARGE: 'O arquivo é grande demais.',
    INTERNAL_ERROR: 'Ocorreu um erro inesperado. Tente novamente.',
    network: 'Não conseguimos conectar ao servidor. Verifique sua conexão.',
  },
  reasons: {
    SUPPORT_TOO_MANY_OPEN:
      'Você já tem 5 solicitações abertas. Aguarde a resposta ou feche uma antes de enviar outra.',
    SUPPORT_AWAITING_REPLY:
      'Você já enviou várias mensagens seguidas. Aguarde o suporte responder.',
    SUPPORT_NOT_YOUR_BOOKING:
      'Esse código de reserva não é da sua conta. Confira ou deixe em branco.',
    SUPPORT_NOT_YOUR_ORGANIZATION: 'Essa empresa não é da sua conta.',
    EMAIL_TAKEN: 'Já existe uma conta com esse e-mail. Entre.',
    CONTACT_TAKEN: 'Esse e-mail ou telefone já pertence a outra conta.',
    WRONG_PASSWORD: 'A senha atual não está correta.',
    CAPTCHA_REQUIRED: 'Confirme que você é uma pessoa para continuar tentando.',
    MFA_REQUIRED: 'Falta o código da verificação em duas etapas.',
    MFA_ADMIN_FIRST:
      'Antes de exigi-la da equipe, ative a sua própria verificação em duas etapas (Minha conta → Segurança); senão você ficaria sem acesso.',
    MFA_SETUP_REQUIRED:
      'A equipe da plataforma deve ativar a verificação em duas etapas (Minha conta → Segurança) antes de continuar.',
    MFA_CODE_INVALID: 'Esse código não está correto. Confira ou use um código de recuperação.',
    MFA_ALREADY_ENABLED: 'A verificação em duas etapas já está ativa.',
    MFA_NOT_ENABLED: 'A verificação em duas etapas não está ativa.',
    MFA_NOT_STARTED: 'Comece de novo: escaneie o código QR e digite o código que o app mostra.',
    PASSKEY_INVALID:
      'Não foi possível verificar essa chave de acesso. Tente de novo ou entre com um código.',
    PASSKEY_LIMIT:
      'Você já tem o número máximo de chaves de acesso. Remova uma para adicionar outra.',
    PASSWORD_PWNED:
      'Essa senha aparece em vazamentos de dados conhecidos. Escolha outra que você não use em nenhum outro lugar.',
    NAME_LOCKED: 'Seu nome não pode ser alterado. Se houver um erro, fale com o suporte.',
    RELOAD_AND_RETRY: 'Os dados mudaram nesse meio-tempo. Recarregue e tente de novo.',
    RIF_TAKEN: 'Já existe uma organização registrada com esse RIF.',
    ALREADY_MEMBER: 'Essa pessoa já é membro da organização.',
    LAST_OWNER: 'A organização deve manter pelo menos um dono.',
    INVITATION_PENDING: 'Essa pessoa já tem um convite pendente.',
    ORGANIZATION_WRONG_STATUS: 'A organização não está em um estado que permita isso.',
    ORGANIZATION_DOCUMENTS_INCOMPLETE:
      'A organização ainda tem documentos para enviar, aceitar ou renovar. Confira-os antes de aprová-la.',
    ORGANIZATION_NOT_APPROVED: 'A organização deve estar aprovada para publicar rotas.',
    ORGANIZATION_NOT_ACTIVE:
      'A organização não está ativa (em análise, suspensa ou rejeitada): não pode operar viagens, vendas nem passagens.',
    MANAGE_ADMINS_OWNER_ONLY: 'Somente um dono pode nomear, alterar ou remover administradores.',
    ORGANIZATION_TYPE_NOT_ALLOWED: 'Este tipo de organização não pode fazer isso.',
    TRANSPORT_MODE_NOT_ALLOWED: 'Sua organização não opera esse tipo de veículo.',
    RIVER_TRANSPORT_DISABLED: 'O transporte fluvial ainda não está ativo na plataforma.',
    SERVICE_NOT_ALLOWED: 'Linhas de mototáxi só publicam rotas urbanas ou suburbanas.',
    MOTORCYCLE_ONE_PASSENGER: 'Uma moto leva um único passageiro e não usa mapa de assentos.',
    TRIP_PACK_NOT_FOR_SALE: 'Esse pacote não está mais à venda.',
    TRIP_PACK_UNPAID_LIMIT:
      'Você já tem pacotes aguardando pagamento: pague-os ou espere que expirem antes de comprar outro.',
    TRIP_PACK_NOT_AWAITING_PAYMENT: 'Esse pacote não espera mais um pagamento.',
    TOURISM_DEPARTURE_CLOSED: 'Esta saída não está mais disponível.',
    TOURISM_PRICE_ON_REQUEST: 'Esta oferta é consultada pelo WhatsApp.',
    TOURISM_NOT_ENOUGH_SEATS: 'Não restam tantas vagas nesta saída.',
    TOURISM_BOOKING_NOT_CANCELLABLE: 'Esta reserva não pode ser cancelada aqui.',
    TOURISM_BOOKING_NOT_AWAITING_PAYMENT: 'Esta reserva não espera mais um pagamento.',
    TOURISM_BOOKING_NOT_REFUNDABLE:
      'Só uma reserva paga e sem reembolso anterior pode ser reembolsada.',
    TOURISM_REVIEW_NOT_ALLOWED:
      'Você pode avaliar depois que a saída acontecer e a reserva estiver paga.',
    TOURISM_REVIEW_EXISTS: 'Você já avaliou esta reserva.',
    TRIP_PACK_NOT_VALID_HERE:
      'Esse pacote não serve para esta partida: verifique o trecho, o tipo de veículo e a empresa.',
    TRIP_PACK_EXHAUSTED: 'O pacote não tem viagens suficientes ou vence antes desta partida.',
    TRIP_PACK_TOO_MANY_BOOKINGS:
      'Você já tem 4 reservas futuras com esse pacote. Use ou cancele alguma antes.',
    TRIP_PACK_ONE_PER_DEPARTURE: 'Você já tem uma reserva com esse pacote nesta partida.',
    MINOR_TOO_YOUNG_ALONE:
      'Uma criança menor de 12 anos deve viajar com um adulto na mesma reserva.',
    MINOR_NEEDS_AUTHORIZATION:
      'Um menor de 12 a 17 anos que viaja sem adulto na reserva precisa da autorização do responsável: marque na reserva.',
    TAXI_STRETCH_NOT_SERVED: 'Nenhuma linha faz esse trecho sob demanda nesse veículo.',
    TAXI_NO_FARE: 'Sua linha não tem tarifa para esse trecho nesse veículo.',
    STOPS_OUTSIDE_ZONE: 'As duas paradas devem ser da mesma zona.',
    APPLICATION_OPEN: 'Você já tem uma solicitação aberta.',
    APPLICATION_DUPLICATE:
      'Já existe uma solicitação com esse documento ou essa placa. Se for sua, entre com sua conta.',
    APPLICATION_COOLDOWN:
      'Sua última solicitação foi rejeitada há pouco. Você poderá enviar outra após 7 dias.',
    DOCUMENT_NOT_REQUIRED: 'Esse documento não é exigido nesta solicitação.',
    DOCUMENT_EXPIRED: 'O documento já venceu. Envie uma cópia vigente.',
    DOCUMENTS_MISSING: 'Envie primeiro os documentos que faltam.',
    DOCUMENTS_EXPIRED_UPLOAD: 'Um dos seus documentos venceu: envie um vigente.',
    DOCUMENTS_REJECTED_REPLACE: 'Substitua os documentos rejeitados antes de enviar.',
    DOCUMENT_NOT_RENEWABLE: 'Este documento não é renovado aqui.',
    RENEWAL_NEEDS_EXPIRY: 'Informe a data de validade da nova cópia.',
    REVIEW_NEEDS_REASON: 'Explique o motivo da rejeição.',
    REVIEW_NEEDS_NOTES:
      'Escreva uma nota para o solicitante: é obrigatória ao rejeitar ou pedir alterações.',
    DOCUMENT_NOT_OF_APPLICATION:
      'Um dos documentos não pertence a esta solicitação. Recarregue a página.',
    ACCEPT_ALL_DOCUMENTS: 'Aceite todos os documentos obrigatórios antes de aprovar.',
    IDENTITY_NUMBER_INVALID: 'Informe um número de documento de identidade válido.',
    APPLICANT_UNDERAGE: 'Os solicitantes devem ter pelo menos 18 anos.',
    PLATE_INVALID: 'Informe uma placa válida.',
    FILE_MISSING: 'Anexe um arquivo.',
    FILE_TYPE_INVALID: 'Envie um arquivo JPG, PNG ou PDF.',
    APPLICATION_LIMIT:
      'Você já enviou 3 solicitações rejeitadas. Fale com o suporte para revisar seu caso.',
    ACCESS_CODE_PENDING: 'Esse documento já tem um código sem uso. Anule-o ou espere vencer.',
    DOCUMENT_EXCEPTION_NOT_ALLOWED: 'Não é permitida exceção para esse documento.',
    DOCUMENT_EXCEPTION_TOO_LONG: 'A exceção pedida é mais longa do que a regra permite.',
    DOCUMENT_EXCEPTION_EXISTS: 'Esta solicitação já teve uma exceção para esse documento.',
    DOCUMENT_EXCEPTION_UNNEEDED: 'Esse documento já está na solicitação: não é preciso exceção.',
    APPLICATION_UNDER_REVIEW: 'Sua solicitação está em análise e não pode ser alterada agora.',
    APPLICATION_WRONG_STATUS: 'A solicitação não está aguardando análise.',
    DRIVER_LEVELS_INVALID:
      'Revise os níveis: o primeiro não exige nada e cada um exige o mesmo ou mais que o anterior.',
    REVIEW_NOT_ALLOWED: 'Ainda não é possível avaliar esta viagem.',
    REVIEW_ALREADY_SENT: 'Você já enviou sua avaliação desta viagem.',
    REVIEW_WINDOW_CLOSED: 'O prazo para avaliar esta viagem acabou.',
    ROAD_REPORT_NOT_ELIGIBLE:
      'Você pode relatar se estiver viajando ou tiver viajado nas últimas 48 horas com uma reserva confirmada, ou se trabalhar em uma empresa de transporte ativa. Você ainda pode confirmar outros relatos.',
    ROAD_REPORT_ROUTE_NOT_TRAVELLED:
      'Escolha uma das rotas em que você está viajando ou viajou nas últimas 48 horas.',
    ROAD_REPORT_CONFIRM_NOT_ELIGIBLE:
      'Só confirmam quem está viajando nessa rota ou viajou por ela nas últimas 48 horas.',
    ROAD_REPORT_DAILY_LIMIT: 'Você atingiu o limite de relatos de hoje. Tente amanhã.',
    ROAD_REPORT_CLOSED: 'Este relato não aceita mais alterações.',
    COLLECTION_ALREADY_OWN: 'Sua empresa já cobra com as próprias contas.',
    COLLECTION_REQUEST_PENDING: 'Você já tem uma solicitação em análise. Aguarde a resposta.',
    COLLECTION_REQUEST_NEEDS_ACCOUNT:
      'Antes de pedir, cadastre e ative pelo menos uma conta de cobrança da sua empresa.',
    COLLECTION_REQUEST_DECIDED: 'Esta solicitação já foi respondida ou cancelada.',
    STOP_NAME_TAKEN: 'Já existe uma parada com esse nome nessa cidade.',
    TOO_MANY_STOP_PROPOSALS:
      'Você já tem várias localidades em revisão. Espere a resposta do VTP antes de propor outra.',
    STOP_PROPOSAL_DECIDED: 'Esta localidade já foi respondida.',
    ZONE_NAME_TAKEN: 'Já existe uma zona com esse nome ou identificador.',
    ZONE_NOT_ACTIVE: 'Ainda não operamos nessa região, ou o serviço está pausado.',
    SERVICE_SUSPENDED:
      'Esta rota não está funcionando no momento. Veja o aviso da linha e tente mais tarde.',
    PROBLEM_ALREADY_REPORTED: 'Você já relatou um problema nesta reserva.',
    PROBLEM_TOO_EARLY: 'Você poderá relatar um problema quando a viagem sair.',
    PROBLEM_WINDOW_CLOSED: 'O prazo para relatar um problema nesta reserva já passou.',
    PROBLEM_REMINDER_TOO_SOON:
      'A empresa foi avisada há pouco. Lembre-a de novo depois de 24 horas.',
    PROBLEM_FOLLOWUP_LIMIT:
      'Você já escreveu à empresa várias vezes sobre este relato. Aguarde a resposta.',
    PROBLEM_FOLLOWUP_CLOSED:
      'O prazo para responder à empresa passou. Escreva ao suporte em Ajuda.',
    ACCESS_CODE_NOT_FOR_DRIVER:
      'O código de acesso é só para motoristas: escolha um motorista desta empresa.',
    LIVE_MAP_OFF: 'Esta rota não tem mapa em tempo real: a empresa o ativa no portal.',
    ROUTE_PUBLISHED: 'Uma rota publicada não é excluída: desative-a.',
    ROUTE_GEOMETRY_INVALID:
      'O arquivo não é um trajeto válido: use um GPX ou GeoJSON com a linha da rota e pontos dentro da Venezuela.',
    ROUTE_WRONG_STATUS: 'A rota não pode mudar para esse estado.',
    ROUTE_NEEDS_SCHEDULE: 'Adicione pelo menos um horário ativo antes de publicar a rota.',
    ROUTE_NEEDS_FARE: 'Defina a tarifa da origem ao destino final antes de publicar a rota.',
    TOO_MANY_SCHEDULES: 'Esta rota já tem o máximo de horários.',
    SCHEDULE_HAS_BOOKINGS: 'Este horário tem reservas: pause-o em vez de excluí-lo.',
    CLOSURE_HAS_BOOKINGS:
      'Já há passageiros com reserva nesse dia. Cancele antes essa saída no Despacho (eles são reembolsados) e marque o dia de novo.',
    CLOSURE_EXISTS: 'Esse dia já está marcado sem serviço.',
    LAYOUT_IN_USE: 'Há horários usando este mapa de assentos. Troque-os antes de excluí-lo.',
    VEHICLE_INSURANCE_EXPIRED:
      'O seguro RCV deste veículo está vencido na data da viagem. Atualize-o em Veículos ou escolha outro veículo.',
    VEHICLE_INSURANCE_MISSING:
      'Este veículo terrestre não tem uma apólice RCV registrada. Cadastre-a em Veículos ou escolha outro veículo.',
    ACCOUNT_HAS_TRIPS:
      'Você tem viagens pagas ou um táxi pendente: cancele ou viaje antes de excluir a conta.',
    ACCOUNT_HAS_REFUNDS:
      'Você tem um pagamento em verificação ou um reembolso a receber: aguarde terminar para excluir a conta.',
    ACCOUNT_OWNS_ORGANIZATION:
      'Você é o único dono de uma empresa: passe a titularidade para outra pessoa antes de excluir a conta.',
    SEAT_TAKEN: 'Alguém acabou de reservar um desses assentos. Volte e escolha outro.',
    TRIP_ALREADY_CLOSED: 'Esta viagem já tem o fechamento de caixa.',
    ADVANCE_NOT_AVAILABLE: 'No momento, seu nível não permite pedir um adiantamento.',
    ADVANCE_OVER_LIMIT: 'O valor ultrapassa o limite de adiantamento do seu nível.',
    ADVANCE_ALREADY_OPEN:
      'Você já tem um adiantamento em andamento. Termine de devolver antes de pedir outro.',
    ADVANCE_WRONG_STATE: 'Este adiantamento já mudou de estado. Recarregue a tela.',
    ADVANCE_PAYMENT_EXCEEDS: 'O pagamento é maior do que falta devolver.',
    EXPENSE_COVER_NOTE_REQUIRED:
      'O valor ou o tipo não coincide com o custo do motorista: escreva por quê (gorjeta, pagamento parcial, erro).',
    EXPENSE_COVER_CURRENCY:
      'O custo da empresa e o do motorista precisam estar na mesma moeda para vincular.',
    EXPENSE_COVER_UNAVAILABLE:
      'Esse custo do motorista não pode ser vinculado: não é deste veículo ou outro custo já o cobre.',
    FIELD_DEVICE_ALREADY_DECIDED: 'Este celular já tem esse status.',
    TRIP_NOT_DEPARTED: 'A viagem ainda não saiu: marque a saída antes de encerrá-la.',
    TOO_MANY_HOLDS:
      'Você tem reservas sem pagar. Pague ou cancele antes de reservar mais assentos.',
    HOLD_COOLDOWN:
      'Várias reservas suas expiraram sem pagamento hoje. Espere algumas horas para reservar mais assentos, ou pague ao reservar.',
    DEPARTURES_EXIST: 'Nesse dia já há saídas: procure e reserve.',
    TOO_MANY_ALERTS: 'Você já espera muitas buscas. Remova uma para adicionar outra.',
    DEPARTURE_NOT_BOOKABLE: 'Esta partida não pode mais ser reservada.',
    DEPARTURE_NOT_CONFIRMED: 'A transportadora ainda não confirmou esta saída.',
    DEPARTURE_ASSIGNMENT_REQUIRED:
      'A empresa precisa atribuir um veículo e um motorista antes de confirmar.',
    BOOKING_NOT_AWAITING_PAYMENT: 'Esta reserva não está mais aguardando pagamento.',
    PAYMENT_METHOD_UNAVAILABLE: 'Essa forma de pagamento não está disponível para esta reserva.',
    PAYMENT_UNDER_REVIEW: 'Estamos verificando o pagamento que você informou; aguarde a resposta.',
    OPERATION_NUMBER_USED:
      'Esse número de operação já foi usado em outro pagamento. Confira o comprovante.',
    CASH_RESERVATION_LIMIT:
      'Você já tem 2 reservas para pagar em dinheiro sem embarcar. Embarque ou cancele uma para reservar outra.',
    CASH_SALE_IDEMPOTENCY_CONFLICT: 'Esse ID de venda offline já foi usado com dados diferentes.',
    CASH_RESERVATION_BLOCKED:
      'Você não pode reservar para pagar em dinheiro por enquanto, porque não embarcou em duas reservas. Pague antecipado.',
    CASH_RESERVATION_TOO_LATE:
      'Faltam menos de 2 horas para a saída: para reservar esta saída, pague antecipado.',
    CASH_NEEDS_VERIFIED_PHONE:
      'Para reservar e pagar em dinheiro, verifique seu telefone: o motorista precisa conseguir avisar você. Você também pode pagar antecipado.',
    CASH_RESERVATION_TOO_MANY_SEATS:
      'Na sua primeira reserva em dinheiro você pode reservar até 2 lugares. Pague o restante antecipado ou embarque nesta viagem para liberar mais.',
    CANNOT_VERIFY_OWN_PAYMENT: 'Você não pode verificar um pagamento feito por você.',
    PAYMENT_NOT_REPORTABLE: 'Este pagamento não pode mais ser informado.',
    PAYMENT_NOT_REPORTED: 'Este pagamento não está aguardando verificação.',
    VEHICLE_PLATE_TAKEN: 'Você já tem um veículo com essa placa.',
    VEHICLE_INACTIVE: 'Esse veículo está inativo.',
    VEHICLE_CAPACITY_MISSING:
      'A lancha não tem registrado quantos passageiros pode levar. Preencha em Veículos ou escolha outro veículo.',
    VEHICLE_CAPACITY_EXCEEDED:
      'A saída tem mais lugares do que a lancha pode levar. Reduza os lugares da saída ou escolha outra lancha.',
    VEHICLE_LIFE_JACKETS_MISSING:
      'A lancha não tem coletes para todos os lugares da saída. Atualize os coletes em Veículos ou escolha outra lancha.',
    VEHICLE_BOAT_PAPERS_MISSING:
      'A lancha está sem a matrícula ou o certificado de navegabilidade. Cadastre-os em Veículos ou escolha outra lancha.',
    VEHICLE_BOAT_PAPERS_EXPIRED:
      'A matrícula ou o certificado de navegabilidade da lancha está vencido na data da viagem. Atualize em Veículos ou escolha outra lancha.',
    VEHICLE_BOAT_ONLY: 'A capacidade e os coletes só são registrados em lanchas.',
    VEHICLE_UNAVAILABLE:
      'Esse veículo está com defeito ou em manutenção. Marque-o como disponível para atribuí-lo.',
    VEHICLE_LAYOUT_MISMATCH: 'Esse veículo tem outro mapa de assentos que esta partida.',
    VEHICLE_MODE_MISMATCH: 'Esse veículo é de outro tipo (ônibus, táxi ou moto) que esta rota.',
    VEHICLE_BUSY: 'Esse veículo já está em outra viagem nesse horário.',
    DRIVER_OFFLINE: 'Fique online para aceitar viagens.',
    DRIVER_DEBT_LIMIT:
      'Você deve comissões acima do limite: pague-as (Meus ganhos) para voltar a ficar online.',
    PAYOUT_NOT_PENDING: 'Esse pagamento não está mais pendente.',
    SCHEDULED_SETTING_CLOSED: 'Essa alteração já foi aplicada ou cancelada.',
    DEBT_REPORT_NOT_WAITING:
      'Esse pagamento já foi revisado: não é mais possível anexar um comprovante.',
    DEBT_REPORT_PENDING:
      'Você já informou um pagamento que estamos verificando: aguarde nossa resposta.',
    DRIVER_SUSPENDED:
      'Sua conta de motorista está suspensa por avaliações baixas enquanto a VTP a revisa. Entraremos em contato.',
    DRIVER_DOCUMENTS_EXPIRED:
      'Sua carteira de motorista ou seu atestado médico venceram: renove-os em Dirija com a VTP para voltar a ficar online.',
    DRIVER_NO_LINE:
      'Para ficar online você precisa dirigir para uma linha de táxis ou mototáxis, ou dirigir com a VTP.',
    VEHICLE_NOT_YOURS: 'Na linha de independentes você só pode usar o seu próprio veículo.',
    DEPARTURE_ALREADY_TAKEN: 'Outro motorista já pegou esta saída.',
    DEPARTURE_NOT_OPEN: 'Esta saída não pode mais ser pega.',
    SCHEDULED_DEPARTURE_LIMIT:
      'Você já tem o máximo de saídas programadas. Cancele uma ou espere que saia.',
    SCHEDULED_DEPARTURE_NOT_ALLOWED: 'Só motoristas independentes podem programar saídas.',
    NO_VEHICLE_FOR_ROUTE:
      'Você precisa de um veículo seu, ativo e deste tipo para pegar esta saída.',
    INDEPENDENT_LINE_EXISTS: 'Já existe a linha de independentes para esse tipo de veículo.',
    INDEPENDENTS_NOT_AVAILABLE:
      'A VTP ainda não recebe motoristas com esse tipo de veículo. Tente mais tarde.',
    INDEPENDENT_NEEDS_VEHICLE:
      'Para trabalhar como independente, cadastre seu veículo com o documento e o seguro.',
    DRIVER_BUSY: 'Esse motorista já está em outra viagem nesse horário.',
    TRIP_CANCELLED: 'Esta partida foi cancelada.',
    TAXI_TERMINAL_NOT_SERVED: 'Nenhuma cooperativa de táxi atende esse terminal no momento.',
    TAXI_RIDE_OPEN: 'Você já tem um táxi em andamento. Abra-o para ver o status.',
    TAXI_RIDE_TAKEN: 'Outro táxi aceitou o pedido, ou ele expirou.',
    TAXI_RIDE_NOT_CANCELLABLE: 'Este táxi não pode mais ser cancelado.',
    TAXI_RIDE_NOT_RELEASABLE: 'Só é possível liberar uma viagem que ainda não começou.',
    DRIVER_RELEASE_COOLDOWN:
      'Você liberou várias viagens já aceitas. Espere um pouco para aceitar mais.',
    TAXI_NO_SHOW_TOO_EARLY:
      'Ainda é cedo para informar que o passageiro não apareceu. Espere os 10 minutos.',
    TAXI_RIDE_WRONG_STEP: 'A viagem mudou de status. Atualize a tela.',
    TAXI_PICKUP_CODE_WRONG: 'Esse não é o código do passageiro. Peça que ele o mostre no app.',
    TAXI_PICKUP_CODE_LOCKED:
      'Muitas tentativas com o código. Libere a viagem ou fale com o suporte.',
    TAXI_LINE_INACTIVE: 'A cooperativa de táxi não está ativa.',
    NOT_A_TAXI_LINE: 'Só cooperativas de táxi atendem pedidos de táxi.',
    COLLECTION_EXCEEDS_DEBT: 'O valor é maior do que a empresa deve à plataforma nessa moeda.',
    PAYOUT_EXCEEDS_BALANCE: 'O repasse é maior que o saldo da empresa nessa moeda.',
    PAYOUT_ALREADY_VOIDED: 'Este repasse já foi anulado.',
    EMPTY_SEATS_NOT_ALLOWED: 'Esta saída não permite pagar os lugares vazios.',
    EMPTY_SEATS_NEED_PAYMENT:
      'Os lugares vazios são pagos online: não podem ser reservados para pagar no embarque nem com um pacote de viagens.',
    EMPTY_SEATS_NONE_LEFT: 'Não restam lugares vazios nesta saída: reserve os lugares normais.',
    EMPTY_SEATS_HOLD_PENDING:
      'Você já tem uma reserva de lugares vazios sem pagar. Pague ou cancele antes de reservar outra.',
    FARES_CHANGED:
      'Outra pessoa alterou as tarifas enquanto você editava. Recarregue a página para ver as mudanças e refaça as suas.',
    FARE_FAR_FROM_OFFICIAL:
      'Alguma tarifa está mais de 50 % distante da tarifa oficial do trecho. Verifique os valores (falta ou sobra um zero?); se estiverem certos, marque a caixa para confirmar.',
    MOTORCYCLE_NOT_ALLOWED_HERE: 'Nesta zona não há mototáxis por trecho.',
    ANNOUNCEMENT_LIMIT: 'Você já tem 3 anúncios ativos. Cancele um para anunciar outro.',
    PACK_ALREADY_EXTENDED:
      'Este pacote já teve a validade estendida uma vez; não pode ser estendido de novo.',
    PACK_NOT_EXTENDABLE:
      'Este pacote não pode ser estendido: precisa estar ativo (ou ter vencido há menos de 7 dias) e ter viagens sem usar.',
    MOTORCYCLE_STRETCH_TOO_LONG:
      'Este trecho é longo demais para uma moto nesta zona. Escolha um carro.',
    RATE_CHANGE_TOO_BIG:
      'A taxa muda demais de uma vez (mais de 50 %). Verifique se está digitada corretamente; se a mudança é real, faça em duas etapas.',
    PAYOUT_CANNOT_APPROVE_OWN:
      'Quem registrou o repasse não pode aprová-lo: outra pessoa de finanças deve aprová-lo.',
    PAYOUT_APPROVAL_NOT_NEEDED: 'Este repasse não precisa de aprovação.',
    PAYOUT_ALREADY_APPROVED:
      'Você já aprovou este repasse, ou ele já tem as aprovações necessárias.',
    PAYOUT_VOID_PENDING: 'Este repasse já tem um pedido de anulação aguardando aprovação.',
    PAYOUT_NO_VOID_REQUEST: 'Este repasse não tem anulação pendente.',
    PAYMENT_NOT_REFUND_DUE: 'Este pagamento não está aguardando reembolso.',
    BOOKING_NOT_CANCELLABLE:
      'Esta reserva não pode mais ser cancelada: o ônibus partiu ou você embarcou.',
    BOOKING_NOT_CONFIRMED: 'Só uma reserva paga tem bilhetes para enviar.',
    BOOKING_SHARING_CLOSED:
      'A viagem chegou ao seu destino; o compartilhamento do bilhete foi encerrado.',
    TICKET_EMAIL_LIMIT:
      'Você já enviou este bilhete várias vezes hoje. Tente amanhã ou compartilhe pelo WhatsApp.',
    EMAIL_UNAVAILABLE: 'O envio de e-mails não está disponível agora. Compartilhe pelo WhatsApp.',
    TRIP_TOO_EARLY:
      'Ainda é cedo: a partida pode ser marcada a partir de 2 horas antes do horário.',
    TRIP_WRONG_STEP:
      'Essa etapa não se aplica: marque primeiro a partida e depois a chegada, uma vez cada.',
    FISCAL_SETTINGS_INCOMPLETE:
      'Preencha os dados fiscais (razão social, RIF e endereço) antes de emitir.',
    BCV_RATE_MISSING: 'Falta a taxa BCV dessa data (ou de um dia anterior).',
    INVOICE_NOT_DRAFT: 'Este documento já foi emitido ou anulado.',
    INVOICE_ALREADY_VOIDED: 'Este documento já foi anulado.',
    INVOICE_RELATED_NOT_ISSUED: 'Emita primeiro a fatura que esta nota de crédito corrige.',
    INVOICE_NUMBER_TAKEN: 'Já existe um documento com esse número ou número de controle.',
    PURCHASE_TAKEN: 'Essa fatura de compra já está registrada.',
    INVOICE_ALREADY_ISSUED: 'A fatura já foi emitida: não é possível mudar o nome dela.',
    ACCOUNT_REQUIRED:
      'Para isso você precisa criar sua conta (e-mail e senha). Suas viagens são mantidas.',
    ACCOUNT_BLOCKED:
      'Esta conta está bloqueada. Se você acha que é um engano, escreva para o suporte.',
    ACCOUNT_NOT_BLOCKABLE:
      'Esta conta não pode ser bloqueada: é da equipe, é a sua ou já não existe.',
    ACCOUNT_NOT_EDITABLE:
      'Esta conta não pode ser editada nem excluída: é a sua, é da equipe (retire o papel primeiro) ou já não existe.',
    PLATFORM_ROLE_LOCKED:
      'O papel de administração não pode ser editado: sempre tem todas as permissões.',
    ACCOUNT_CONTACT_REQUIRED: 'Uma conta precisa de pelo menos um e-mail ou um telefone.',
    PLATFORM_ROLE_NOT_ASSIGNABLE:
      'Você não pode mudar esse papel: a conta é a sua, é um convidado, está bloqueada ou foi apagada.',
    NOT_A_GUEST: 'Esta conta já está registrada.',
    TELEGRAM_DISABLED: 'O Telegram ainda não está disponível.',
    TERMINAL_LINK_EXISTS: 'Esta linha já tem uma solicitação ou vínculo vigente com esse terminal.',
    TERMINAL_LINK_NOT_PENDING: 'Esta solicitação já foi respondida ou encerrada.',
    NOT_A_TERMINAL: 'Essa organização não é um terminal ativo.',
    VEHICLE_STICKER_REVOKED: 'Este adesivo foi substituído: não pode ser usado para inspecionar.',
    INSPECTION_NEEDS_DETAIL: 'Diga qual problema encontrou (uma opção ou uma nota).',
    INSPECTION_PHOTO_LIMIT: 'Uma inspeção leva até 4 fotos.',
    REFERRALS_DISABLED: 'O programa de convites não está ativo no momento.',
    REFERRAL_CODE_UNKNOWN: 'Esse código de convite não existe. Confira com quem te passou.',
    REFERRAL_OWN_CODE: 'Esse é o seu próprio código: compartilhe com outra pessoa.',
    REFERRAL_ALREADY_APPLIED: 'Você já usou um código de convite nesta conta.',
    REFERRAL_NOT_NEW: 'O código de convite só vale antes da sua primeira reserva paga.',
    INSPECTION_PHOTO_CLOSED:
      'O tempo para adicionar fotos a esta inspeção (30 minutos) passou, ou você não a registrou.',
    INCIDENT_ALREADY_REVIEWED: 'Esta ocorrência já foi revisada; vale a primeira decisão.',
    IDENTITY_NOT_APPROVED_FOR_CREDENTIAL:
      'Sua verificação de identidade ainda não foi aprovada, então você não pode obter a credencial.',
  },
};

export const SHARED_MESSAGES: Record<Locale, SharedMessages> = { es, en, 'pt-BR': ptBR };

export function sharedMessages(locale: Locale): SharedMessages {
  return SHARED_MESSAGES[locale];
}

/**
 * Text for an API error the user should see, in `locale`: the reason's, then the code's, else the
 * API's own message (validation details and older conflicts are specific enough), else generic.
 */
export function apiErrorText(
  locale: Locale,
  error: { code?: ApiErrorCode | 'NETWORK'; reason?: ApiErrorReason; message?: string },
): string {
  const messages = SHARED_MESSAGES[locale];
  if (error.code === 'NETWORK') return messages.errors.network;
  if (error.reason && messages.reasons[error.reason]) return messages.reasons[error.reason];
  if (error.code && messages.errors[error.code]) return messages.errors[error.code]!;
  return error.message || messages.errors.INTERNAL_ERROR;
}
