# Qué falta para la primera versión en Casacoima con conductores independientes o línea propia

Auditoría del 6 de diciembre de 2026, hecha por el asistente leyendo el código y los documentos:
**no** se probó nada en teléfonos reales ni en un servidor, y no es un pentest. Complementa la
[auditoría previa al piloto](auditoria-piloto-2026-12.md) (fugas y seguridad) y el
[análisis de Casacoima](casacoima-2026-11.md). Supone que la v1 arranca con **taxis y mototaxis**
(conductores de «Conduce con VTP» y los de una línea propia), y que los autobuses y carritos por
puesto de otras empresas vienen después.

## En una frase

El código de la v1 para este caso está completo. Lo que falta es **ponerlo en línea, cargar datos
reales, definir tres reglas de negocio y probarlo con teléfonos de verdad**. Hay **un hueco de
código real**: un conductor independiente **sin correo no puede entrar**.

## 1. Bloqueantes (sin esto no se abre)

| #   | Qué falta                                                                                                                                  | Quién           | Notas                                                                                                                                                |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Dominio, servidor, HTTPS, copias de seguridad con restauración probada ([guía de lanzamiento](../deployment/launch-guide.md), pasos 1 a 5) | Dueño + técnico | Hoy no hay nada desplegado                                                                                                                           |
| 2   | **Correo (SMTP)**                                                                                                                          | Dueño           | Los códigos de entrada llegan por correo: sin SMTP **nadie inicia sesión**                                                                           |
| 3   | Cuenta de Expo, APK firmado y probado en teléfonos reales; credenciales de push de Android; clave de Google Maps                           | Dueño + técnico | Los avisos de «tienes un viaje» y el mapa solo se ven en un teléfono real. Sin push, el conductor no se entera de las solicitudes con la app cerrada |
| 4   | Revisión del abogado (Condiciones para Conductores Independientes, privacidad, cobro por cuenta de terceros)                               | Dueño           | Los textos son borradores                                                                                                                            |
| 5   | Datos reales de Casacoima: zona activa, paradas, tarifas de cada tramo (taxi y moto) y la tarifa oficial                                   | Dueño, en campo | La base trae una sola «Parada Casacoima» aproximada. Sin tramos con tarifa no hay viajes por WhatsApp ni en la app                                   |
| 6   | **Quién verifica los pagos y los reclamos, en qué horario**                                                                                | Dueño           | Los pagos son manuales (ADR-027). Para taxis el cobro es directo al conductor, pero soporte, SOS y suspensiones siguen necesitando una persona       |

## 2. ✅ Hueco de código resuelto (ADR-065): el conductor independiente sin correo no entraba

**Verificado en el código.** El código de acceso (ADR-061) lo genera el dueño de una empresa para
**sus** conductores (`access-codes.service.ts` exige una membresía con rol conductor). El
independiente se registra por su cuenta desde «Conduce con VTP», y esa cuenta se crea con correo.
Quien no tiene correo, o no sabe usarlo, no puede ni enviar la solicitud. La línea propia sí lo
resuelve (tú generas el código), pero los independientes no.

**Resuelto con el «alta asistida»** (ADR-065, `/admin/independent-codes`); además, una cédula o una placa no puede tener dos solicitudes abiertas y tras un rechazo hay que esperar 7 días. Propuesta original: «alta asistida»: una persona de la plataforma o de la línea crea la
solicitud del conductor con sus datos y le genera un código de acceso de un solo uso; el conductor
lo escribe en la app y completa los documentos desde su teléfono. Hay que cubrir también la
renovación de documentos y la recuperación de la cuenta (hoy sin correo depende de quien la creó).

## 3. Decisiones de negocio pendientes (hay que fijarlas antes del primer conductor)

1. **Comisión de los independientes**: hoy es 0 %. Subirla solo rige 30 días después de avisar
   (Condiciones, 4.2), así que conviene arrancar con la que de verdad quieres cobrar.
   Con comisión, el conductor que cobra directo al pasajero acumula una **deuda** con la línea de
   VTP; con un saldo por debajo de −US$ 20 / −Bs. 800 (`DRIVER_DEBT_LIMIT`) no se conecta. Revisa
   ese límite y cómo te paga la deuda (la reporta en la app y finanzas la confirma, ADR-046).
2. **Documentos exigidos**: el alta pide cédula, licencia, certificado médico, carnet de circulación
   y póliza RCV, y sin RCV vigente el vehículo no toma viajes. Si muchos conductores de Casacoima
   no tienen alguno, decide si lo exiges igual, das un plazo, o los aceptas «con aviso». Hoy el
   código no tiene una excepción por documento (no lo vi; confirma antes de prometerla).
3. **Cobro del taxi y la moto**: sigue pagándose al conductor. Es lo más simple para el piloto;
   deja claro en la línea propia cómo se rinde el dinero si quieres cobrar por la plataforma.
4. **Tarifa**: tarifas fijas por tramo publicadas por la línea; la oficial solo avisa. Decide quién
   las mantiene al día (el pasaje se ajusta cada mes y se ancla al dólar).

## 4. Riesgos de operación propios de taxis y motos

| Riesgo                                                                                                                  | Qué hacer                                                                                                                                                                    |
| ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Los taxis y motos necesitan señal** de los dos lados (no hay modo sin conexión como en la validación de boletos)      | Medir la cobertura en El Triunfo, Sierra Imataca y las salidas hacia Tucupita; definir qué se hace si no hay señal (el pasajero llama o acuerda a mano)                      |
| El pasajero sin la app: WhatsApp automático está **apagado** hasta configurar la API de Meta (verificación del negocio) | Mientras tanto, atender por [WhatsApp de soporte](../guides/whatsapp-soporte.md) y cargar el viaje en **Administración → Taxis por WhatsApp**                                |
| La app es solo para **Android** (iPhone viene después)                                                                  | Dilo en la promoción; la web y WhatsApp cubren a quien tenga iPhone                                                                                                          |
| Botón SOS: llama al 911; sin señal no hay alternativa                                                                   | Definir quién atiende **Emergencias** en `/admin`, en qué horario, y a quién avisa                                                                                           |
| Pocos conductores en línea: el pasajero ve «sin conductores» y se va                                                    | Reclutar un grupo pequeño y concentrado; por privacidad el mapa muestra disponibilidad solo con 2 o más conductores libres (ADR-063)                                         |
| Los pagos a los independientes los hace finanzas a mano cada semana (mínimo US$ 5 · Bs. 200)                            | Reservar el día y a la persona; pedir a cada conductor desde el día 0 los datos donde quiere cobrar (**Mis cobros**, ver la [guía de conductores](../guides/conductores.md)) |

## 5. Pruebas que faltan (nunca se hicieron fuera de pruebas automáticas)

- Compilar el APK y probarlo en 2 o 3 teléfonos Android baratos reales: instalación, tamaño,
  permisos de ubicación, push con la app cerrada, consumo de batería y de datos.
- Ensayar el guion de abajo con 3 conductores y unos 10 pasajeros durante una semana.
- Restaurar una copia de seguridad en el servidor real (`restore-check.sh`).
- Cifrar los archivos sin señal de la app de transportistas (abierto desde la auditoría anterior;
  afecta sobre todo a quien valida boletos de autobús).

## 6. Guion mínimo del piloto de taxis y motos (línea propia + independientes)

El [guion suburbano](../guides/piloto-suburbano.md) es de una ruta de autobús: no cubre este caso.

| #   | Quién                   | Qué hace                                                                        | Debe pasar                                                                           |
| --- | ----------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 1   | Administración          | Crea y activa la zona; carga paradas, tramos con tarifa y la tarifa oficial     | La búsqueda y los precios del taxi salen en la app                                   |
| 2   | Administración          | Crea la línea propia y los códigos de acceso de sus conductores                 | El conductor entra con su código                                                     |
| 3   | Conductor independiente | Envía su solicitud con vehículo y documentos                                    | La administración la ve en `/admin`; la aprueba y el conductor entra a la línea      |
| 4   | Conductor               | Se conecta («Conectarme») y comparte su ubicación                               | Aparece disponible cerca de la terminal (con 2 o más)                                |
| 5   | Pasajero                | Pide un taxi por la app y otro por WhatsApp (soporte manual)                    | Ve el precio antes de pedir; un conductor lo toma; se ve su nombre, placa y posición |
| 6   | Conductor               | Termina el viaje; el pasajero lo califica                                       | Queda en su calificación; una nota baja avisa                                        |
| 7   | Pasajero                | Toca **SOS** en un viaje de prueba                                              | La persona de guardia ve la alerta en `/admin` y sabe qué hacer                      |
| 8   | Administración          | Prueba una solicitud con un documento vencido y una suspensión por calificación | El conductor queda desconectado y recibe el motivo                                   |
| 9   | Administración          | Paga a un conductor su semana y registra la referencia                          | El conductor ve el pago                                                              |

**Criterios para abrir:** una semana sin errores que impidan pedir, tomar o terminar un viaje; las
cuentas de la semana cuadran; alguien respondió cada solicitud de soporte y cada SOS en el horario
acordado; las revisiones legales hechas.

## 7. Orden recomendado

1. Decisiones de la sección 3 (no cuestan dinero).
2. Dominio, servidor, SMTP y cuenta de Expo (pasos 1 a 4 de la guía de lanzamiento).
3. **Alta asistida de conductores sin correo** (sección 2): única pieza de código que falta.
4. Datos reales de Casacoima y APK en 2 o 3 teléfonos.
5. Piloto de la sección 6 con una línea pequeña; abrir después de la revisión legal.
