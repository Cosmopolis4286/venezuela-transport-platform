/**
 * Help center for operators and drivers (ADR-171): the same questions, guides and news in the
 * operator portal (web) and in the transport app. Spanish only, like those two products.
 * Framework-free: plain data and two helpers.
 */

export type HelpAudience = 'organization' | 'driver';

export interface HelpFaq {
  id: string;
  question: string;
  answer: string;
  /** Who sees it; omitted means everyone. */
  audience?: HelpAudience;
}

export interface HelpGuide {
  id: string;
  title: string;
  summary: string;
  steps: string[];
  audience?: HelpAudience;
  /** The user guide (docs/guides) that goes deeper. */
  doc?: string;
}

export interface HelpNews {
  /** When it shipped (YYYY-MM or YYYY-MM-DD). */
  date: string;
  title: string;
  text: string;
  audience?: HelpAudience;
}

export const HELP_FAQ: HelpFaq[] = [
  {
    id: 'sin-senal',
    question: '¿Qué pasa si me quedo sin señal?',
    answer:
      'La app de transportistas guarda lo que haces (validar boletos, ventas en efectivo, salida y llegada) y lo envía sola cuando vuelve la señal. Los boletos de tus pasajeros se validan sin conexión con el código QR.',
    audience: 'driver',
  },
  {
    id: 'validar-pin',
    question: 'Un pasajero no puede mostrar el QR, ¿cómo valido su boleto?',
    answer:
      'Pídele el PIN de su boleto (aparece debajo del QR en su app) o su documento y búscalo en la lista del viaje. También puedes validarlo a mano desde «Salidas y pasajeros».',
  },
  {
    id: 'cobros',
    question: '¿Cuándo y cómo recibo el dinero de los boletos?',
    answer:
      'Cada boleto pagado genera una ganancia en tu saldo, menos la comisión de la plataforma. En «Finanzas → Saldo» ves lo disponible y los pagos hechos. Los pagos se hacen en el ciclo acordado con la plataforma.',
    audience: 'organization',
  },
  {
    id: 'cancelar-salida',
    question: '¿Puedo cancelar una salida que ya tiene reservas?',
    answer:
      'Sí. Los pasajeros reciben un aviso y su dinero pasa a la cola de reembolsos. Para no perder pasajeros, es mejor mover la salida de hora que cancelarla.',
    audience: 'organization',
  },
  {
    id: 'asignar-conductor',
    question: '¿Cómo asigno el vehículo y el conductor de una salida?',
    answer:
      'En «Despacho» elige la salida, el vehículo y el conductor. El conductor ve el viaje en su app y los pasajeros ven su nombre, foto y placa.',
    audience: 'organization',
  },
  {
    id: 'equipo',
    question: '¿Cómo agrego a mi equipo (conductores, inspectores, personal)?',
    answer:
      'Desde el resumen de la organización invita a la persona por correo y elige su rol. Cada rol solo ve lo que le corresponde.',
    audience: 'organization',
  },
  {
    id: 'documentos',
    question: '¿Por qué me piden renovar documentos?',
    answer:
      'Licencia, certificado médico y papeles del vehículo tienen fecha de vencimiento. Te avisamos antes de que venzan; con un documento vencido no puedes recibir viajes hasta renovarlo.',
  },
  {
    id: 'taxi-linea',
    question: '¿Cómo se reparten los viajes de taxi o moto?',
    answer:
      'El pedido llega a todas las unidades en línea cerca del pasajero y se queda con la primera que lo acepta. Ponte «En línea» solo cuando puedas tomar viajes.',
    audience: 'driver',
  },
  {
    id: 'calificacion',
    question: '¿Qué pasa con las calificaciones bajas?',
    answer:
      'Los pasajeros califican el viaje. Si tu promedio baja de forma sostenida, la plataforma puede suspender temporalmente tu cuenta para revisarla. Puedes ver tus reseñas en la app.',
    audience: 'driver',
  },
  {
    id: 'cambiar-datos',
    question: '¿Cómo cambio mi correo, mi teléfono o mi contraseña?',
    answer:
      'En «Mi cuenta». Si no puedes entrar, usa «Olvidé mi contraseña» en la pantalla de inicio de sesión o escribe a soporte.',
  },
];

export const HELP_GUIDES: HelpGuide[] = [
  {
    id: 'primeros-pasos',
    title: 'Primeros pasos de una empresa',
    summary: 'De registrar la empresa a vender el primer boleto.',
    steps: [
      'Registra la empresa y sube sus documentos; el equipo de la plataforma los revisa.',
      'Con la empresa aprobada, crea tus rutas, paradas y tarifas.',
      'Registra tus vehículos con su mapa de asientos.',
      'Publica los horarios de salida.',
      'Invita a conductores e inspectores a tu equipo.',
    ],
    audience: 'organization',
    doc: 'empresas.md',
  },
  {
    id: 'dia-de-salida',
    title: 'El día de la salida',
    summary: 'Asignar, abordar, validar y cerrar un viaje.',
    steps: [
      'En «Despacho», asigna el vehículo y el conductor.',
      'El conductor marca la salida en su app («Voy saliendo» avisa a los pasajeros).',
      'Valida los boletos con el QR o el PIN al abordar.',
      'Al llegar, el conductor marca la llegada y el viaje se cierra.',
    ],
    doc: 'conductores.md',
  },
  {
    id: 'cobros-liquidaciones',
    title: 'Cobros y liquidaciones',
    summary: 'Entender tu saldo, la comisión y los pagos.',
    steps: [
      'Cada boleto pagado suma a tu saldo en la moneda de la tarifa.',
      'La plataforma descuenta su comisión y las devoluciones por cancelaciones.',
      'En «Finanzas → Saldo» revisas lo pendiente y los pagos hechos.',
      'En «Reportes» ves ventas y ocupación por ruta y por día.',
    ],
    audience: 'organization',
    doc: 'empresas.md',
  },
  {
    id: 'conducir-con-vtp',
    title: 'Conducir por tu cuenta con VTP',
    summary: 'Registro, documentos y cómo recibir viajes.',
    steps: [
      'Crea tu cuenta en la app de transportistas y envía tu solicitud con tus documentos.',
      'Cuando te aprueben, pasa a «En línea» para recibir viajes.',
      'Acepta un viaje, recoge al pasajero y márcalo como iniciado y terminado.',
      'Revisa «Mis cobros» y «Mi ganancia» para ver lo que ganas.',
    ],
    audience: 'driver',
    doc: 'conductores.md',
  },
  {
    id: 'ventas-efectivo',
    title: 'Vender un puesto en efectivo',
    summary: 'Cobrar a bordo y que quede registrado.',
    steps: [
      'En la app, entra en «Ventas en efectivo».',
      'Elige la salida y los puestos libres.',
      'Registra al pasajero y confirma el cobro.',
      'El puesto queda vendido para todos y el dinero se suma a tu cuenta con la plataforma.',
    ],
    audience: 'driver',
    doc: 'conductores.md',
  },
  {
    id: 'seguridad',
    title: 'Seguridad en el viaje',
    summary: 'Verificación del pasajero, SOS y viaje compartido.',
    steps: [
      'Antes de arrancar, revisa que el pasajero coincida con el viaje.',
      'El pasajero puede compartir su viaje con familiares desde su app.',
      'Ante una emergencia usa el botón SOS: avisa a la plataforma con tu ubicación.',
    ],
    audience: 'driver',
  },
];

export const HELP_NEWS: HelpNews[] = [
  {
    date: '2026-12-20',
    title: 'Boletos compartidos y consulta de reserva',
    text: 'Los pasajeros pueden compartir sus boletos por WhatsApp o correo y consultar su reserva con el código y su documento, sin cuenta.',
  },
  {
    date: '2026-12',
    title: 'Ubicación del pasajero en los taxis',
    text: 'Si el pasajero lo permite, el conductor ve dónde está al aceptar el viaje.',
    audience: 'driver',
  },
  {
    date: '2026-12',
    title: 'Reventa de puestos por tramo',
    text: 'Un puesto que se libera a mitad de ruta puede venderse otra vez para el tramo restante.',
    audience: 'organization',
  },
];

/** Entries that apply to `audience` (those with no audience are for everyone). */
export function forHelpAudience<T extends { audience?: HelpAudience }>(
  items: readonly T[],
  audience: HelpAudience,
): T[] {
  return items.filter((item) => !item.audience || item.audience === audience);
}

/** The WhatsApp text that starts a suggestion for the platform (ADR-171). */
export const HELP_SUGGESTION_MESSAGE =
  'Hola, tengo una sugerencia para mejorar la plataforma VTP: ';
