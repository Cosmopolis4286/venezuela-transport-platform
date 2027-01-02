# Protección del pasajero ante retrasos y cambios operativos

Estado: propuesta de producto para implementación. No constituye todavía una garantía automática ni modifica contratos vigentes.

## Principio

El pasajero no debe pagar una penalidad ni perder su reserva cuando la causa del incumplimiento es atribuible al transportista o a la plataforma. La hora comunicada por el operador debe ser una referencia auditable y no puede usarse para perjudicar al pasajero.

## Reglas

1. Cada anuncio de retraso debe conservar hora original, hora anunciada, autor, motivo y fecha de publicación. No sobrescribir el historial con el último valor.
2. Si el operador adelanta la salida respecto de la última hora comunicada, el pasajero que se presentó razonablemente conforme a esa comunicación no debe tratarse como no-show.
3. Si el retraso del operador provoca que el pasajero pierda una conexión comprada en VTP, mostrar alternativas y priorizar reubicación gratuita en el siguiente tramo disponible. No garantizar conexiones entre operadores cuando las reservas sean independientes; explicar ese límite antes de pagar.
4. Si el operador cambia la unidad, debe informar unidad/conductor nuevos y preservar el derecho del pasajero a abordar con su reserva válida. No exigir una compra nueva ni un pago duplicado.
5. Si el operador cancela la salida, mantener el reembolso completo ya establecido, incluyendo el cargo por servicio y la devolución de viajes de paquetes según sus reglas.
6. Si no existe unidad alternativa o salida razonable, escalar a soporte para solución y/o reembolso según la causa y la política aplicable. No cerrar el caso como no-show.
7. Los retrasos, cambios y cancelaciones deben poder consultarse desde la reserva y quedar en el historial del operador.

## Señales y datos mínimos

- Hora programada y hora efectiva.
- Cada anuncio de retraso (minutos, motivo, autor, timestamp).
- Cambio de unidad/conductor y confirmación de recepción del pasajero.
- Registro de abordaje/no-show con actor, hora y dispositivo.
- Conexión afectada y alternativas ofrecidas/aceptadas/rechazadas.
- Resultado: reubicado, reembolsado, aceptó alternativa o reclamación abierta.

## Casos de aceptación

- El operador anuncia retraso y luego adelanta la salida: no se marca no-show automáticamente al pasajero protegido por el anuncio.
- El operador cambia el vehículo: QR de la reserva sigue válido y la nueva unidad queda reflejada.
- El retraso hace perder un tramo posterior comprado en VTP: se ofrecen alternativas sin cargo atribuible al pasajero.
- La empresa cancela: reembolso completo y estado visible.
- El pasajero llega tarde por causa propia: esta protección no concede reubicación automática; se evalúa por el flujo separado de reubicación por llegada tardía.
- Los eventos permanecen disponibles para soporte y auditoría.

## Dependencias

- Historial append-only de anuncios de retraso (el estado actual TripDelay no basta por sí solo).
- Reglas de conexión y alternativas por tramo.
- Registro fiable de abordaje y salida real, incluidos eventos sincronizados offline.
- Notificaciones con confirmación/estado de entrega cuando sea posible.

## Lanzamiento

Primero persistir historial y proteger contra salida adelantada. Después integrar cambios de unidad y conexiones. No activar automatismos de compensación económica hasta revisar el impacto contable y jurídico.
