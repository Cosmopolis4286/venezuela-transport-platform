# Corredor piloto VTP: Casacoima – San Félix – Tucupita

Estado: diseño funcional y datos de demostración; **no es un inventario de servicios reales**.

## Objetivo

Validar en un solo corredor los flujos de transporte suburbano e interurbano, incluyendo autobuses, carros por puesto/taxis, mototaxis para los tramos apropiados y encomiendas. El piloto debe facilitar la movilidad y mejorar la ocupación y los ingresos de los transportistas sin publicar disponibilidad ficticia.

## Cobertura funcional actual del seed

El script `infrastructure/scripts/seed-demo.mjs` ya prepara escenarios ilustrativos para:

- Servicio suburbano Casacoima – San Félix – Puerto Ordaz en autobús.
- Tarifas por tramo de taxis y mototaxis en la zona suburbana.
- Rutas interurbanas Casacoima – El Triunfo – Tucupita en ambos sentidos para autobús.
- Ofertas de taxi interurbano en ambos sentidos para una línea comercial y la línea independiente de VTP.
- Salidas de demostración y encomiendas de ejemplo.

Todos los horarios, tarifas, coordenadas, operadores, placas, pasajeros y volúmenes generados por el seed son ficticios. No se deben interpretar como oferta confirmada ni copiar a producción. El seed solo debe ejecutarse contra una base local de desarrollo.

## Hallazgo técnico y corrección

La creación inicial de las rutas interurbanas omitía una ruta completa si ya existía otra con el mismo nombre. Esto dejaba bases antiguas con rutas incompletas (por ejemplo, sin tarifas o sin todos los horarios) sin posibilidad de reconciliarlas al volver a ejecutar el seed.

El seed ahora reconcilia las rutas existentes por nombre estable:

1. Crea la ruta únicamente si no existe.
2. Actualiza las tarifas de demostración.
3. Consulta los horarios existentes y agrega solo los que falten.
4. Activa la ruta si estaba inactiva.
5. Mantiene la carga idempotente para evitar duplicar rutas y horarios.

## Reglas para el piloto real

Antes de habilitar una ruta para pasajeros reales, un responsable debe verificar:

- Nombre local y punto exacto de cada parada (coordenadas tomadas en sitio).
- Operador, teléfono de contacto y autorización para publicar.
- Tipo de vehículo, placa, capacidad, conductor y documentos vigentes.
- Sentido de circulación, paradas intermedias y duración observada.
- Horario fijo, frecuencia real o condición de salida «cuando se complete la capacidad».
- Tarifa por cada par de paradas, moneda, fecha de vigencia y evidencia de la fuente.
- Capacidad de equipaje y condiciones para transportar encomiendas.
- Cobertura de datos móviles y procedimiento sin conexión.
- Responsable de atención de incidentes y protocolo de emergencia.

Cada dato debe registrar fuente, responsable, fecha de verificación y fecha de próxima revisión. Si un operador no confirma una salida, debe mostrarse como no confirmada o no disponible; nunca como salida garantizada.

## Flujo recomendado para el pasajero

1. Buscar origen y destino.
2. Comparar alternativas disponibles por autobús, carro compartido/taxi y, solo en trayectos adecuados, mototaxi.
3. Consultar operador, tarifa, horario confirmado, punto de abordaje y capacidad.
4. Reservar el tramo o los tramos.
5. Recibir avisos de cambios, cancelaciones y conexiones.
6. Consultar opciones alternativas si el operador suspende el servicio.

La conexión entre operadores no debe presentarse como una reserva única garantizada hasta que existan reglas de transbordo, tolerancia, reembolso y liquidación entre las partes.

## Métricas mínimas del piloto

- Salidas publicadas, confirmadas, realizadas y canceladas.
- Ocupación por salida y por tramo.
- Espera real del pasajero.
- Diferencia entre tarifa publicada y cobrada.
- Ingresos brutos y costos declarados por viaje.
- Encomiendas recibidas, transportadas y entregadas.
- Incidentes por cada cien viajes.
- Disponibilidad de vehículos y tiempo fuera de servicio.

## Secuencia de entrega

1. Consolidar seed y rutas de demostración (esta entrega).
2. Probar búsqueda, reserva, despacho, salida, llegada y cancelación en ambos sentidos.
3. Incorporar confirmación de disponibilidad y salidas por cupos sin inventar frecuencias.
4. Terminar costos y rentabilidad de los transportistas junto al PR existente #433.
5. Completar cobro, trazabilidad y liquidación de encomiendas junto a los PR existentes #435 y #436.
6. Realizar levantamiento presencial antes de activar datos reales.

## Criterios de aceptación

- Ejecutar dos veces el seed no duplica rutas ni horarios.
- Una ruta existente pero incompleta recibe tarifas y horarios faltantes.
- Se mantienen los dos sentidos Casacoima–Tucupita.
- Las ofertas de taxi se mantienen separadas por operador.
- Los datos ficticios están identificados como demostración.
- Los flujos de pasajeros, despacho y encomiendas se prueban con la API y la base locales.
