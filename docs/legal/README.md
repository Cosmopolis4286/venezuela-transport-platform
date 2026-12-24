# Documentos legales

> **Borradores pendientes de revisión legal.** Estos textos los preparó el equipo técnico a partir
> de la normativa venezolana (y de la brasileña, por los pagos con PIX) y del funcionamiento real
> de la plataforma. **No son asesoría jurídica** ni garantizan cumplimiento ante las autoridades:
> antes de operar con usuarios y dinero reales, un abogado venezolano debe revisarlos, completarlos
> y aprobarlos. Mientras `revisado_por_abogado` sea `false` en [empresa.json](empresa.json), las
> páginas públicas muestran un aviso de «versión preliminar».

## Qué hay

| Documento                                                                                     | Para quién                                                      | Publicado en                                 |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------- |
| [Términos y Condiciones de Uso](terminos-y-condiciones.md)                                    | Todos los usuarios                                              | `/{idioma}/legal/terminos`                   |
| [Política de Privacidad](politica-de-privacidad.md)                                           | Todos (incluye la sección LGPD para Brasil)                     | `/{idioma}/legal/privacidad`                 |
| [Política de Cancelación y Reembolsos](politica-de-cancelacion-y-reembolsos.md)               | Pasajeros                                                       | `/{idioma}/legal/cancelacion-y-reembolsos`   |
| [Condiciones para Empresas](condiciones-para-empresas.md)                                     | Empresas de transporte, líneas de taxis, terminales             | `/{idioma}/legal/condiciones-para-empresas`  |
| [Condiciones para Conductores Independientes](condiciones-para-conductores-independientes.md) | Taxistas y mototaxistas de la línea de independientes (ADR-039) | `/{idioma}/legal/conductores-independientes` |
| [Política de Cookies](politica-de-cookies.md)                                                 | Visitantes del sitio                                            | `/{idioma}/legal/cookies`                    |
| [Registro de tratamientos](registro-de-tratamientos.md)                                       | Interno                                                         | —                                            |
| [Conservación y borrado de datos](conservacion-y-borrado.md)                                  | Interno                                                         | —                                            |
| [Derechos de los titulares e incidentes de seguridad](derechos-e-incidentes.md)               | Interno (procedimientos)                                        | —                                            |

Las páginas se generan desde estos archivos: después de editar uno, ejecuta
`pnpm --filter @vtp/web legal:build` y confirma el resultado (`src/content/legal.generated.ts`).
Una prueba falla si el archivo generado no coincide con estos documentos.

## Datos de la empresa

Los textos usan marcadores como `{{razon_social}}` o `{{rif}}`, que se reemplazan con los valores
de [empresa.json](empresa.json). Hay que completar: razón social, RIF, domicilio fiscal, datos del
registro mercantil, correos de soporte y privacidad, teléfono, sitio web, ciudad de los tribunales
competentes, responsable de protección de datos y proveedor/país del alojamiento. Al cambiar un
texto de forma importante, sube `version` (fecha `AAAA-MM-DD`): la plataforma pedirá a los usuarios
aceptar la nueva versión.

## Cómo se aceptan

- Al **registrarse con correo y contraseña** (web y apps) hay que marcar «Acepto los Términos y la
  Política de Privacidad».
- Al **crear la cuenta con un código**, el botón indica que continuar implica aceptarlos.
- La API guarda la **versión aceptada y la fecha** (`users.terms_version`, `users.terms_accepted_at`)
  y la auditoría registra `user.terms_accepted`. Cuando cambia la versión, el portal y las apps
  piden aceptar la nueva.

## Normativa considerada

**Venezuela**

- Constitución (1999): art. 28 (_habeas data_), art. 60 (honor, vida privada, confidencialidad y
  límites al uso de la informática), art. 117 (derechos de las personas consumidoras y usuarias).
- Jurisprudencia de la Sala Constitucional del TSJ sobre principios de protección de datos
  personales (no hay una ley general de protección de datos).
- Decreto con Fuerza de Ley sobre Mensajes de Datos y Firmas Electrónicas (2001): validez de la
  contratación y los documentos electrónicos.
- Ley Especial contra los Delitos Informáticos (2001).
- Ley de Transporte Terrestre (2008) y normativa del INTT: permisos, seguros, lista de pasajeros.
- Ley Orgánica de Precios Justos y normativa de la SUNDDE: derechos de las personas en el acceso a
  bienes y servicios, reclamos.
- Ley Orgánica para la Protección de Niños, Niñas y Adolescentes: viajes de menores.
- Ley Orgánica contra la Delincuencia Organizada y Financiamiento al Terrorismo (2012) y
  normativa sobre legitimación de capitales.
- Código Orgánico Tributario y providencias del SENIAT sobre facturación; Código de Comercio
  (conservación de libros y comprobantes).
- Normativa sobre criptoactivos (Decreto Constituyente sobre el Sistema Integral de Criptoactivos
  y la autoridad competente en la materia).

**Brasil** (usuarios que pagan con PIX o residen allá)

- Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018).
- Código de Defesa do Consumidor (Lei nº 8.078/1990).

## Lista para el abogado

Puntos que la revisión debe resolver o confirmar (marcados también en el [roadmap](../roadmap.md)):

1. **Recibir pagos por cuenta de terceros** (modo «cobra la plataforma»): si exige autorización,
   registro o una figura especial ante SUDEBAN u otra autoridad, o si conviene operar solo con el
   modo «cobra la empresa» hasta tenerla.
2. **Pagos en USDT**: requisitos vigentes de la autoridad de criptoactivos y del régimen de
   prevención de legitimación de capitales (registro, límites, debida diligencia).
3. **PIX y usuarios en Brasil**: si recibir pagos de brasileños exige una institución o socio en
   Brasil, y si hace falta nombrar un _encarregado_ y traducir la Política de Privacidad al
   portugués (recomendado).
4. **Facturación**: confirmar que cada empresa emite la factura del pasaje y {{nombre_comercial}}
   factura solo su comisión, y el tratamiento del IVA de cada parte.
5. **Plazos de conservación** de la [tabla](conservacion-y-borrado.md): ajustarlos a las normas
   mercantiles, tributarias, de transporte y de prevención de legitimación de capitales.
6. **Datos sensibles**: el certificado médico de los conductores (dato de salud); confirmar el
   consentimiento y el acceso restringido.
7. **Viajes de menores**: alcance de la autorización exigida por la LOPNNA para viajes nacionales. La plataforma aplica por ahora
   una política propia (ADR-247): un menor de 12 años no viaja sin adulto en la reserva y de 12 a 17
   hace falta la declaración del representante y su autorización escrita al abordar; las edades
   son constantes (`minors.ts`) para ajustarlas. Confirmar también que la política de privacidad
   cubra la fecha de nacimiento de los menores.
8. **Responsabilidad e indemnidad**: límites válidos frente a consumidores (no se pueden renunciar
   derechos) y frente a las empresas.
9. **Jurisdicción** y fuero del consumidor.
10. **Traducciones**: hoy el texto que rige es el español; decidir si publicar versiones en inglés
    y portugués y cuál prevalece.
11. **Contratos con proveedores** (alojamiento, correo, Expo/Google/Apple, bancos): acuerdos de
    confidencialidad y tratamiento de datos.
12. Registro de la marca «{{nombre_comercial}}» ante el SAPI.
13. **Conductores independientes** (ADR-039,
    [Condiciones](condiciones-para-conductores-independientes.md)):
    - que la línea de independientes no configure una **relación de trabajo** (Ley Orgánica del
      Trabajo, los Trabajadores y las Trabajadoras): libertad de horario, sin exclusividad,
      vehículo propio, sin subordinación; revisar los indicios de laboralidad;
    - si {{nombre_comercial}}, al administrar esa línea, necesita **permisos del INTT** o
      municipales como operadora de taxis o mototaxis, o si bastan los de cada conductor;
    - la **comisión** por esos viajes (hoy 0 %, ADR-045) y su tratamiento tributario (IVA,
      retenciones), y quién factura el viaje;
    - la cláusula de **neutralidad** frente a las líneas privadas (Condiciones para Empresas, 4.8)
      y la normativa de competencia;
    - la **deuda de comisiones** de los viajes pagados en efectivo: compensarla con lo que se le
      debe al conductor, impedirle conectarse al pasar el límite (Condiciones, 4.4) y pagarle cada
      semana por cuenta de {{nombre_comercial}} (4.3);
    - el **bloqueo por documentos vencidos** (2.4) y la **suspensión por calificación** (5.2) como
      medidas del contrato, con revisión de una persona antes de levantarlas.
14. **Calificaciones y comentarios** de los pasajeros: alcance de su uso para suspender
    conductores y moderación de comentarios con datos personales.
15. **Seguridad en los viajes** (ADR-043, Términos 6.10): que la cláusula de que
    {{nombre_comercial}} **no es un servicio de emergencias** y no garantiza un tiempo de respuesta
    sea válida frente a consumidores, y el tratamiento de la **ubicación del conductor** y del
    viaje compartido (Política de Privacidad).
