# Reubicación del pasajero que llega tarde

Estado: propuesta de producto para implementación. Este documento no habilita todavía un endpoint ni autoriza cobros.

## Objetivo

Evitar que un pasajero que pierde una salida interurbana quede sin alternativa durante horas o hasta el día siguiente, sin convertir el retraso en un derecho automático a abordar cualquier vehículo.

## Reglas de elegibilidad

1. La reserva debe estar pagada y confirmada.
2. La salida original debe constar como no abordada por ese pasajero y como salida efectivamente realizada o cerrada por no-show.
3. La solicitud debe corresponder a la misma ruta, fecha y tramo de origen/destino. No se permite cambiar silenciosamente el destino.
4. Solo se ofrecen salidas futuras, confirmadas por el operador, con vehículo/conductor válidos cuando sean obligatorios y capacidad real para todos los pasajeros.
5. Una reserva con abordaje registrado, viaje iniciado para ese pasajero o devolución ya iniciada no puede reubicarse.
6. No se promete disponibilidad: si no existe una alternativa compatible, se presentan las opciones de soporte/reembolso que correspondan a la política y a la causa.

## Precio y consentimiento

- Primera reubicación de la reserva: sin penalidad de plataforma, cuando el operador acepte y exista asiento.
- Si la nueva salida tiene tarifa superior, mostrar diferencia y pedir aceptación expresa antes de mover.
- Si tiene tarifa inferior, no cobrar diferencia; definir si se devuelve o acredita el excedente antes de habilitar la función.
- No aplicar una mora porcentual automática ni deuda cobrable en un viaje futuro.
- Cualquier tarifa operativa excepcional debe ser fija, visible antes de confirmar, configurable por política y aprobada jurídicamente. No incluirla en la primera versión.

## Transacción y seguridad

- La operación debe ejecutarse en transacción con bloqueo de la reserva y de los asientos de destino.
- Revalidar capacidad y estado de salida en el servidor; no confiar en disponibilidad enviada por el cliente.
- Idempotencia obligatoria para evitar dos movimientos por doble toque o reintento de red.
- Invalidar QR/ticket anterior y emitir ticket nuevo; preservar ambos eventos en auditoría.
- Notificar al pasajero y operador, y mostrar salida anterior, nueva salida, unidad, hora y asiento.
- No mover reservas con asientos vacíos comprados para uso exclusivo, paquetes u otros productos hasta definir expresamente su tratamiento.

## API y experiencia esperadas

- Consultar alternativas elegibles para una reserva perdida.
- Cotizar antes de confirmar: elegibilidad, salida destino, asientos, diferencia de precio y cualquier cargo (cero en el MVP).
- Confirmar la reubicación con idempotency key.
- La app debe explicar por qué una salida no es elegible y no mostrar botones que prometan una plaza no bloqueada.

## Casos de aceptación

- Dos pasajeros compiten por el último asiento: solo uno confirma.
- Dos solicitudes simultáneas sobre la misma reserva: solo una produce movimiento.
- La salida alternativa deja de estar confirmada entre consulta y confirmación: no se mueve la reserva.
- Un pasajero ya abordado no puede reubicarse.
- La reserva mantiene ruta/tramo/fecha; el QR viejo deja de validar.
- Sin alternativas: la app informa claramente que no hay plaza disponible y ofrece contactar soporte.
- No se cobra una mora al pasajero por un retraso atribuible al transportista.

## Alcance del primer lanzamiento

Implementar primero para reservas interurbanas pagadas, con una única reubicación gratuita y misma fecha/ruta/tramo. Excluir paquetes, reservas cash y compras de asientos vacíos hasta cubrir sus reglas y pruebas.
