# Conservación y borrado de datos (interno)

Reglas para guardar y eliminar datos personales. Los plazos son propuestas que debe confirmar la
revisión legal (ver [README](README.md#lista-para-el-abogado)).

## Plazos

| Datos                                                                                       | Plazo propuesto                                           | Fundamento                                                                                      | Cómo se cumple hoy                                                                                                                                                          |
| ------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cuenta (correo, teléfono, nombre, contraseña)                                               | Mientras exista                                           | Contrato                                                                                        | Se anonimiza al borrar la cuenta (abajo)                                                                                                                                    |
| Reservas, boletos, listas de pasajeros                                                      | 10 años                                                   | Comprobantes mercantiles y tributarios; normativa de transporte                                 | Los nombres y documentos de los pasajeros se borran al vencer                                                                                                               |
| Punto de referencia y ubicación de la recogida en la puerta                                 | 30 días después del viaje                                 | Recoger al pasajero en su casa (ADR-054)                                                        | Se borran solos; también al borrar la cuenta                                                                                                                                |
| Comentario de un reporte de problema del pasajero                                           | 2 años                                                    | Atender el reclamo (ADR-059)                                                                    | Se borra solo; también al borrar la cuenta (el tipo, el estado y la respuesta se conservan)                                                                                 |
| Fotos de una inspección de vehículo                                                         | 1 año                                                     | Respaldar el resultado de la inspección (ADR-104)                                               |
| Foto adjunta a un reporte del estado de las vías                                            | 30 días                                                   | Verificar el reporte; puede mostrar rostros o placas (ADR-137)                                  |
| Código de acceso de un conductor sin correo (nombre, hash)                                  | 90 días tras vencer, usarse o anularse                    | Acceso seguro sin correo (ADR-061)                                                              | Se borra solo; también al borrar la cuenta                                                                                                                                  |
| Pagos, reembolsos, liquidaciones                                                            | 10 años                                                   | Código de Comercio, Código Orgánico Tributario, prevención de legitimación de capitales         | Se conservan                                                                                                                                                                |
| Expedientes KYC y sus archivos                                                              | Mientras trabaje + 5 años                                 | Seguridad de los pasajeros; prevención de legitimación de capitales                             | Rechazados o de cuentas borradas: archivos y datos se borran a los 5 años de la revisión                                                                                    |
| Documentos de una organización de transporte (RIF, acta, permiso, cédula del representante) | Mientras la organización exista + 5 años si fue rechazada | Verificar la afiliación; prevención de legitimación de capitales; defensa de reclamos (ADR-218) | Rechazadas: el archivo se borra a los 5 años de la decisión; queda el registro (tipo, nombre, tamaño, huella SHA-256 y decisión) como prueba de lo entregado                |
| Foto del conductor                                                                          | Mientras trabaje                                          | La ven los pasajeros de sus viajes pagados (ADR-053)                                            | Al aprobar otra se borra la anterior; rechazada se borra el archivo; se borra al borrar la cuenta                                                                           |
| Vehículos de conductores independientes                                                     | Mientras trabaje en la línea                              | Contrato; seguridad de los pasajeros                                                            | Al borrar la cuenta se desactivan y dejan de estar a su nombre                                                                                                              |
| Sesiones                                                                                    | Hasta vencer o revocarse                                  | Seguridad                                                                                       | Se revocan al cerrar sesión, cambiar la contraseña o borrar la cuenta                                                                                                       |
| Códigos de un solo uso                                                                      | Minutos (registro 12 meses)                               | Seguridad                                                                                       | Vencen solos; se borran a los 12 meses                                                                                                                                      |
| Identificadores push                                                                        | Hasta desinstalar o cerrar sesión                         | Contrato                                                                                        | Se eliminan al cerrar sesión, al fallar la entrega o al borrar la cuenta                                                                                                    |
| Registro de avisos                                                                          | 12 meses                                                  | Soporte                                                                                         | Se borra a los 12 meses                                                                                                                                                     |
| Mensajes de WhatsApp                                                                        | 90 días                                                   | Soporte                                                                                         | Se borran a los 90 días                                                                                                                                                     |
| Boletos guardados en el teléfono del conductor (nombre, documento enmascarado)              | 3 días                                                    | Validar sin señal (ADR-049)                                                                     |
| Pantallas guardadas en el teléfono del conductor (viajes, pasajeros, rutas)                 | 3 días                                                    | Trabajar sin señal (ADR-051)                                                                    |
| Boletos pagados guardados en el teléfono del pasajero (nombres, documento, QR)              | 2 días después del viaje                                  | Mostrar el boleto sin señal (ADR-050)                                                           |
| Chats de WhatsApp (número, nombre)                                                          | 1 año sin mensajes                                        | Contrato; soporte                                                                               | Se borran al año sin mensajes                                                                                                                                               |
| Disponibilidad de conductores                                                               | Mientras exista la cuenta                                 | Contrato                                                                                        | Un registro por conductor que se reemplaza; se borra al borrar la cuenta                                                                                                    |
| Ubicación del conductor (taxi y moto en línea; viaje con mapa en tiempo real)               | Mientras está en línea o el viaje está en curso           | Contrato y consentimiento                                                                       | Solo la última (y la anterior en el viaje); se borra al desconectarse o al marcar la llegada (o a los 10 minutos sin abrir la app; la del viaje, a las 6 horas sin llegada) |
| Alertas de emergencia de los viajes                                                         | Con el viaje, hasta 5 años                                | Seguridad; defensa de reclamos                                                                  | Se borran con el viaje                                                                                                                                                      |
| Enlace para compartir un viaje                                                              | Unas horas tras terminar el viaje                         | Contrato                                                                                        | Deja de funcionar a las 2 horas de terminar el viaje                                                                                                                        |
| Auditoría                                                                                   | 2 años                                                    | Seguridad; prueba                                                                               | Se borra a los 2 años                                                                                                                                                       |

**Purga automática:** la API ejecuta una vez al día `RetentionService`
(`apps/api/src/modules/retention`), que aplica estos plazos: borra los códigos, avisos y auditoría
vencidos, las sesiones revocadas o vencidas hace más de 30 días, los mensajes de WhatsApp de más
de 90 días y los chats de WhatsApp sin mensajes en un año; reemplaza por «—» el nombre y el
documento de los pasajeros de más de 10 años y la dirección, notas, teléfono y comentario de calificación de los taxis de más
de 5 años; borra los archivos y datos de los expedientes KYC rechazados o de cuentas borradas a
los 5 años de su revisión, y borra los archivos de los documentos de las organizaciones rechazadas a los 5 años de la decisión (el registro con la huella SHA-256 se conserva). Las reservas, pagos y liquidaciones se conservan como comprobantes
contables (sin datos personales al vencer). Si cambia un plazo, cambiar también `RETENTION` en
`retention.service.ts`. El resultado queda en los registros (`Retention sweep`).

## Borrar una cuenta

`DELETE /api/v1/me` (desde Mi cuenta en la web y en las apps) o a pedido por
{{correo_privacidad}}. Se rechaza con `409` mientras la persona tenga:

- reservas pagadas de salidas que aún no ocurrieron o un taxi en curso (`ACCOUNT_HAS_TRIPS`);
- pagos en verificación o reembolsos por recibir (`ACCOUNT_HAS_REFUNDS`);
- una empresa de la que es el único dueño (`ACCOUNT_OWNS_ORGANIZATION`).

Al borrar, en una transacción:

1. se vacían correo, teléfono, nombre, apellido y contraseña de `users`, el estado pasa a
   `deleted` y se registra `deleted_at`;
2. se revocan todas las sesiones y se eliminan los identificadores push;
3. se eliminan sus membresías e invitaciones pendientes, y los vehículos que tenía como conductor
   independiente se desactivan y dejan de estar a su nombre;
4. se borran sus fotos de conductor y sus archivos (ADR-053);
5. se registra `user.deleted` en la auditoría (sin datos personales).

Lo que la ley obliga a conservar (reservas, pagos, listas de pasajeros, expedientes KYC) queda
guardado sin vínculo con una cuenta activa y se elimina al vencer su plazo. Si la persona vuelve a
registrarse con el mismo correo, obtiene una cuenta nueva sin su historial.
