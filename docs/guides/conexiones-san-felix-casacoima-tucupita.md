# Conexión terrestre: San Félix ↔ Casacoima ↔ Tucupita

## Estado del escenario

Este documento describe cómo debe conectarse la red de demostración. No certifica que existan horarios, tarifas, operadores o unidades disponibles en la operación real.

El seed prepara tres tramos conceptuales:

1. San Félix ↔ Casacoima: servicio suburbano de autobús.
2. Casacoima ↔ El Triunfo ↔ Tucupita: servicio interurbano de autobús.
3. Casacoima ↔ El Triunfo ↔ Tucupita: ofertas de taxi interurbano de líneas comerciales e independientes.

El seed completa los dos retornos que faltaban: **Puerto Ordaz → San Félix** y **San Félix → Casacoima**. Así quedan disponibles los dos sentidos del corredor suburbano sin alterar las rutas originales Casacoima → San Félix y San Félix → Puerto Ordaz.

## Conexiones que debe resolver la búsqueda

| Origen      | Destino       | Composición esperada                                      |
|-------------|---------------|-----------------------------------------------------------|
| San Félix   | Tucupita      | San Félix → Casacoima → Tucupita                          |
| Tucupita    | San Félix     | Tucupita → Casacoima → San Félix                          |
| Puerto Ordaz| Tucupita      | Puerto Ordaz → San Félix → Casacoima → Tucupita           |
| Tucupita    | Puerto Ordaz  | Tucupita → Casacoima → San Félix → Puerto Ordaz           |

Las combinaciones son sugerencias de viaje, no una reserva integrada. Cada tramo conserva su operador, tarifa, disponibilidad y proceso de reserva independiente. La aplicación debe informar claramente dónde ocurre el transbordo y cuánto tiempo hay entre llegadas y salidas.

## Reglas de publicación

- No mostrar como confirmado un servicio que el operador no haya confirmado.
- La frecuencia de 15 minutos, los horarios, precios y coordenadas del seed son ficticios.
- Antes de activar operación real, verificar puntos exactos de abordaje, frecuencia, capacidad, tarifas, tiempos y días de servicio.
- Si no existe conexión compatible para la fecha consultada, no sugerirla.
- No recomendar un transbordo con tiempo insuficiente para caminar, abordar y atender equipaje.
- Si los tramos pertenecen a empresas distintas, explicar que cada reserva es independiente y que la conexión no está protegida por una garantía común.

## Validación funcional pendiente en entorno local

1. Cargar los datos demo en una base vacía.
2. Ejecutar nuevamente el seed y comprobar que no duplique las dos rutas de retorno ni sus frecuencias.
3. Buscar San Félix → Tucupita y Tucupita → San Félix.
4. Buscar Puerto Ordaz → Tucupita y comprobar la composición de dos transbordos cuando los horarios lo permitan.
5. Probar un horario sin conexión y confirmar que no se muestra un itinerario imposible.
6. Confirmar cada tramo de forma independiente y comprobar que el precio total solo se presenta cuando todas las tarifas están disponibles y comparten moneda.
