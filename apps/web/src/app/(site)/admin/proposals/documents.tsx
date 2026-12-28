import {
  PROPOSAL_SETTLEMENT_LABELS,
  formatPercent,
  proposalDate,
  proposalRoutes,
  type Proposal,
} from '@vtp/shared-types';

/** What is left blank prints as a line to fill in by hand. */
function Blank({ value, wide = false }: { value: string | null | undefined; wide?: boolean }) {
  const text = value?.trim();
  if (text) return <strong>{text}</strong>;
  return (
    <span
      aria-label="(en blanco)"
      className={`inline-block border-b border-black align-baseline ${wide ? 'w-64' : 'w-36'}`}
    >
      &nbsp;
    </span>
  );
}

function Heading({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-5 mb-1 text-base font-semibold break-after-avoid">{children}</h2>;
}

function Sheet({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-2 bg-white p-8 text-[15px] leading-relaxed text-black print:max-w-none print:p-0">
      <h1 className="text-center text-2xl font-bold">{title}</h1>
      {children}
    </article>
  );
}

const commission = (value: string) => {
  const text = formatPercent(value);
  return <Blank value={text} />;
};

/** The pilot agreement (docs/guides/acuerdo-de-piloto.md) with this company's data. */
export function Agreement({ p }: { p: Proposal }) {
  const routes = proposalRoutes(p.routes);
  const start = proposalDate(p.startDate);
  return (
    <Sheet title="Acuerdo de piloto">
      <p>
        Entre <Blank value={p.vtpName} wide />, RIF <Blank value={p.vtpRif} />, con domicilio en{' '}
        <Blank value={p.vtpAddress} wide /> («<strong>VTP</strong>»), y{' '}
        <Blank value={p.companyName} wide />, RIF <Blank value={p.companyRif} />, con domicilio en{' '}
        <Blank value={p.companyAddress} wide />, representada por{' '}
        <Blank value={p.representativeName} wide />, cédula <Blank value={p.representativeId} /> («
        <strong>la Empresa</strong>»), se acuerda lo siguiente.
      </p>

      <Heading>1. Para qué sirve</Heading>
      <p>
        La Empresa probará la plataforma de VTP para vender sus puestos y gestionar sus salidas, por
        un tiempo corto y con pocas rutas, para que ambas partes vean si conviene seguir. Es un{' '}
        <strong>piloto</strong>: no obliga a ninguna a continuar después.
      </p>

      <Heading>2. Qué se prueba</Heading>
      <ul className="list-disc pl-6">
        <li>
          <strong>Rutas del piloto:</strong>{' '}
          {routes.length > 0 ? routes.join('; ') : <Blank value="" wide />}, con los horarios,
          tarifas y unidades que la Empresa cargue en el portal.
        </li>
        <li>
          <strong>Qué hace VTP:</strong> aprueba la empresa, la acompaña en la puesta en marcha y la
          primera salida, y le da soporte por <Blank value={p.supportChannel} /> en horario de{' '}
          <Blank value={p.supportHours} />.
        </li>
        <li>
          <strong>Qué hace la Empresa:</strong> carga y mantiene al día rutas, horarios, tarifas,
          unidades y papeles; atiende a sus pasajeros; y presta el viaje con sus propias unidades y
          conductores.
        </li>
      </ul>

      <Heading>3. Duración</Heading>
      <p>
        El piloto dura <Blank value={String(p.durationDays)} /> días desde <Blank value={start} />.
        Al terminar se revisa juntos y, si ambas partes quieren, se pasa a las condiciones normales
        por escrito. Si no, termina sin costo.
      </p>

      <Heading>4. Lo que cuesta</Heading>
      <ul className="list-disc pl-6">
        <li>
          <strong>Sin cuota fija ni pago por adelantado.</strong>
        </li>
        <li>
          <strong>Comisión</strong> solo sobre los boletos vendidos por la plataforma:{' '}
          {commission(p.pilotCommissionPercent)} durante el piloto.{' '}
          {formatPercent(p.afterCommissionPercent) ? (
            <>Después, si continúan, {commission(p.afterCommissionPercent)}, por escrito.</>
          ) : (
            <>Después, si continúan, se acuerda por escrito.</>
          )}
        </li>
        <li>
          Las ventas en efectivo registradas por los conductores de la Empresa y las encomiendas{' '}
          <strong>no llevan comisión</strong> durante el piloto.
        </li>
        <li>
          La comisión se descuenta del saldo de la Empresa. VTP emitirá la factura por su cargo por
          servicio conforme a la ley.
        </li>
      </ul>

      <Heading>5. Cobros y liquidaciones</Heading>
      <ul className="list-disc pl-6">
        <li>
          Lo cobrado por la plataforma se liquida a la Empresa{' '}
          <strong>{PROPOSAL_SETTLEMENT_LABELS[p.settlementFrequency]}</strong>, en la moneda de la
          tarifa, a la cuenta que la Empresa indique en el portal,{' '}
          <strong>menos la comisión</strong>.
        </li>
        <li>
          Durante el piloto el pago en línea con tarjeta o banco puede estar limitado o simulado.
          Los pagos se reciben en <strong>efectivo</strong> y por <strong>Pago Móvil</strong> con
          referencia, que VTP o la Empresa concilian. Nunca se piden datos bancarios por WhatsApp.
        </li>
        <li>
          Si un pasajero cancela, aplica la <strong>política de reembolsos</strong> de{' '}
          <Blank value={p.refundPolicy} wide />, que el pasajero ve antes de pagar. El reembolso se
          descuenta de lo que ganó la Empresa por esa reserva.
        </li>
      </ul>

      <Heading>6. Responsabilidades</Heading>
      <ul className="list-disc pl-6">
        <li>
          <strong>La Empresa es quien presta el transporte</strong> y responde por sus unidades,
          conductores, permisos, seguros (incluida la póliza RCV vigente de cada unidad) y por la
          seguridad de sus pasajeros.
        </li>
        <li>
          <strong>VTP es la plataforma que conecta</strong> a pasajeros y empresas y cobra una
          comisión por ello. No presta el transporte ni responde por la ejecución del viaje.
        </li>
        <li>Una unidad sin documentos vigentes no puede tomar viajes; la plataforma lo avisa.</li>
        <li>
          Las partes se avisan de inmediato de cualquier incidente grave, accidente o queja seria.
        </li>
      </ul>

      <Heading>7. Disponibilidad del servicio</Heading>
      <p>
        VTP hará lo razonable para que la plataforma funcione, pero durante el piloto{' '}
        <strong>no garantiza disponibilidad continua</strong> ni ausencia de errores. La Empresa
        conserva sus propios medios de venta (taquilla, efectivo) y no depende solo de la
        plataforma. VTP avisa de cualquier falla que afecte ventas y corrige lo que pueda con
        prioridad.
      </p>

      <Heading>8. Datos</Heading>
      <ul className="list-disc pl-6">
        <li>
          Los datos de la Empresa (rutas, ventas, unidades, equipo) son de la Empresa; VTP los usa
          para prestar el servicio y para estadísticas <strong>agregadas</strong>, sin revelarlos a
          otras empresas.
        </li>
        <li>
          Los datos de los pasajeros se tratan según la política de privacidad de VTP. La Empresa
          los usa solo para prestar el viaje y no los cede a terceros.
        </li>
        <li>
          Si el acuerdo termina, la Empresa puede pedir una <strong>copia</strong> de sus ventas y
          reportes; VTP conserva lo que la ley exija.
        </li>
      </ul>

      <Heading>9. Marca y comunicación</Heading>
      <p>
        Cada parte conserva su marca. La Empresa podrá usar en sus mensajes «disponible en VTP», y
        VTP podrá nombrar a la Empresa como parte del piloto{' '}
        <strong>{p.mayNameCompany ? 'sin' : 'con'}</strong> su permiso previo por escrito.
      </p>

      <Heading>10. Terminación</Heading>
      <p>
        Cualquiera de las partes puede terminar el piloto{' '}
        <strong>avisando por escrito con {p.noticeDays} días</strong>. Si la Empresa incumple de
        forma grave (documentos falsos, cobros indebidos a pasajeros, riesgos de seguridad), VTP
        puede <strong>suspenderla de inmediato</strong> y lo notifica con el motivo. Al terminar, se
        cierran las ventas ya hechas: los viajes vendidos se cumplen o se reembolsan, y el saldo
        pendiente se liquida.
      </p>

      <Heading>11. Cambios</Heading>
      <p>
        Cualquier cambio a este acuerdo se hace <strong>por escrito</strong> y firmado por ambas
        partes.
      </p>

      <Heading>12. Ley aplicable</Heading>
      <p>
        Rige la ley de la <strong>República Bolivariana de Venezuela</strong>. Las diferencias se
        tratan primero de buena fe entre las partes y, si no se resuelven, ante{' '}
        <Blank value={p.jurisdiction} wide />.
      </p>

      <p className="mt-6 break-after-avoid">
        En <Blank value={p.city} />, a <Blank value="" /> de <Blank value="" /> de{' '}
        <Blank value="" />, en dos ejemplares.
      </p>
      <table className="mt-6 w-full break-inside-avoid border-collapse text-left">
        <thead>
          <tr>
            <th className="w-1/2 border-b border-black pb-1">Por VTP</th>
            <th className="w-1/2 border-b border-black pb-1">Por la Empresa</th>
          </tr>
        </thead>
        <tbody>
          {['Nombre:', 'Cargo:', 'Firma:'].map((row) => (
            <tr key={row}>
              <td className="h-14 align-bottom">{row}</td>
              <td className="h-14 align-bottom">{row}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Sheet>
  );
}

/** The one-page commercial proposal (docs/guides/incorporar-una-empresa.md, part 1). */
export function Offer({ p }: { p: Proposal }) {
  const routes = proposalRoutes(p.routes);
  const pilot = formatPercent(p.pilotCommissionPercent);
  const after = formatPercent(p.afterCommissionPercent);
  return (
    <Sheet title="Propuesta para su empresa">
      <p className="text-center">
        Preparada para <Blank value={p.companyName} wide />
      </p>

      <Heading>Qué es</Heading>
      <p>
        Una plataforma donde sus pasajeros ven sus salidas, compran su puesto y reciben un boleto en
        el teléfono, por la web, por WhatsApp o en la app. No tienen que bajar nada para comprar. Su
        empresa sigue siendo suya: sus rutas, sus horarios, sus precios, su gente.
      </p>

      <Heading>Qué ganan</Heading>
      <ul className="list-disc pl-6">
        <li>
          <strong>Más gente ve sus salidas</strong>, sin gastar en publicidad: buscan por origen,
          destino y fecha.
        </li>
        <li>
          <strong>Boletos con código</strong>: el conductor o el inspector lo escanea (también sin
          señal) y se acaban los boletos repetidos o falsos.
        </li>
        <li>
          <strong>Lista de pasajeros por salida</strong>, con puestos vendidos, apartados y libres,
          en el teléfono.
        </li>
        <li>
          <strong>Cuentas claras</strong>: cuánto se vendió, cuánto es de la empresa y cuánto de la
          plataforma, por ruta y por día. Cierre de caja por carro.
        </li>
        <li>
          <strong>Avisos al pasajero</strong> si hay un retraso o cambio de salida, sin llamar uno
          por uno.
        </li>
        <li>
          <strong>Su dinero de la app</strong> se liquida{' '}
          {PROPOSAL_SETTLEMENT_LABELS[p.settlementFrequency]}, en la moneda de la tarifa.
        </li>
      </ul>

      <Heading>Qué NO cambia</Heading>
      <ul className="list-disc pl-6">
        <li>
          Siguen vendiendo en la <strong>taquilla</strong> y cobrando en <strong>efectivo</strong>;
          el taquillero lo registra.
        </li>
        <li>Sus conductores y sus unidades son los mismos. Nadie trabaja para la plataforma.</li>
        <li>Los precios los pone la empresa.</li>
        <li>
          Si el pasajero cancela, aplica la política de reembolsos de{' '}
          <Blank value={p.refundPolicy} />; el pasajero la ve antes de pagar.
        </li>
      </ul>

      <Heading>Qué cuesta</Heading>
      <p>
        <strong>Sin cuota fija ni pago por adelantado.</strong> Solo una comisión sobre los boletos
        vendidos por la plataforma: <Blank value={pilot} /> durante los primeros{' '}
        <Blank value={String(p.durationDays)} /> días
        {after ? <> y {after} después</> : <>; si continúan, se acuerda por escrito</>}. Las ventas
        en efectivo registradas por sus conductores y las encomiendas no llevan comisión por ahora.
        Si la empresa no vende por la plataforma, no paga nada.
      </p>

      {routes.length > 0 ? (
        <>
          <Heading>Rutas del piloto</Heading>
          <ul className="list-disc pl-6">
            {routes.map((route) => (
              <li key={route}>{route}</li>
            ))}
          </ul>
        </>
      ) : null}

      <Heading>Cómo se empieza (una semana)</Heading>
      <ol className="list-decimal pl-6">
        <li>Se registra la empresa y se suben sus papeles (la plataforma los revisa).</li>
        <li>Se cargan 1 o 2 rutas con horarios, precios y unidades.</li>
        <li>
          Se invita al equipo: taquillero, despachador y conductores, y se les muestra la app.
        </li>
        <li>Se hace una salida de prueba con boletos reales.</li>
        <li>A las dos semanas se revisa: qué funcionó, qué se cambia, si se amplía.</li>
      </ol>

      <Heading>Qué necesitamos de ustedes</Heading>
      <p>
        Una persona de la empresa que decida (el dueño o un administrador), un taquillero o
        despachador que use el portal, y los papeles de la hoja «qué traer».
      </p>

      <Heading>Importante</Heading>
      <p>
        Es un <strong>piloto</strong>. Hoy el pago en línea con tarjeta o banco todavía es simulado;
        se cobra en efectivo y con Pago Móvil, que se concilia con la referencia.
      </p>

      <p className="mt-6">
        <Blank value={p.vtpName} wide />
        {p.supportChannel ? <> · {p.supportChannel}</> : null}
      </p>
    </Sheet>
  );
}

const CHECKLIST: { title: string; items: string[] }[] = [
  {
    title: 'De la empresa',
    items: [
      'RIF de la empresa (foto o PDF)',
      'Acta constitutiva (empresas de autobuses)',
      'Permiso de transporte con su fecha de vencimiento',
      'Cédula del representante legal',
      'Nombre comercial y logo (opcional, se sube después)',
      'Teléfono, correo y dirección de la oficina o terminal',
      'Quién será el dueño en la plataforma (cuenta con correo propio)',
    ],
  },
  {
    title: 'De cada unidad',
    items: [
      'Placa',
      'Certificado de circulación',
      'Póliza RCV vigente, con vencimiento (sin ella la unidad no toma viajes)',
      'Permiso de transporte de la unidad, con vencimiento',
      'Cantidad de puestos y cómo están distribuidos (para el mapa de puestos)',
      'Comodidades que ofrece (aire, wifi, agua, equipaje), si quieren mostrarlas',
    ],
  },
  {
    title: 'De las rutas',
    items: [
      'Origen, destino y paradas intermedias',
      'Horarios de salida y duración aproximada',
      'Tarifa por tramo y la moneda (dólares o bolívares)',
      'Qué días no hay servicio (feriados) y cómo avisan cuando no sale',
      'Tramos de encomiendas, si los llevan',
    ],
  },
  {
    title: 'Del equipo',
    items: [
      'Quién cobra en taquilla (taquillero) y quién despacha',
      'Lista de conductores con teléfono',
      'Quién ve las cuentas (contador) y quién puede cancelar o mover una salida',
    ],
  },
  {
    title: 'De los cobros',
    items: [
      'Cómo quieren cobrar lo de la app: cuenta bancaria a su nombre y titular',
      'Si ofrecen Pago Móvil y con qué datos (se escribe en el portal, nunca por WhatsApp)',
      'La política de reembolsos que aceptan (la estándar o una propia)',
      'Cómo quieren recibir sus liquidaciones (cada cuánto)',
    ],
  },
];

/** The "what to bring" checklist (docs/guides/incorporar-una-empresa.md, part 2). */
export function Checklist({ p }: { p: Proposal }) {
  return (
    <Sheet title="Qué traer">
      <p className="text-center">
        Para <Blank value={p.companyName} wide />
      </p>
      <p className="text-center text-sm">
        Marquen lo que ya tienen. La plataforma no aprueba la empresa hasta que los papeles estén
        aceptados.
      </p>
      {CHECKLIST.map((group) => (
        <section key={group.title} className="break-inside-avoid">
          <Heading>{group.title}</Heading>
          <ul className="flex flex-col gap-1">
            {group.items.map((item) => (
              <li key={item} className="flex gap-2">
                <span
                  aria-hidden
                  className="mt-1 inline-block h-4 w-4 shrink-0 border border-black"
                />
                {item}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="mt-4 text-sm">
        Dudas: <Blank value={p.supportChannel} />
        {p.supportHours ? <> · {p.supportHours}</> : null}
      </p>
    </Sheet>
  );
}
