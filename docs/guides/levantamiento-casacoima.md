# Levantamiento de datos en Casacoima

Lista para llevar al campo antes del piloto. Sin estos datos la app funciona, pero con una sola
parada de prueba («Parada Casacoima»): no hay nada real que buscar ni comprar. Ninguno exige
tecnología; basta un teléfono para sacar fotos, anotar y compartir la ubicación.

**Regla de oro:** anota lo que **cobra y hace hoy** la gente, no lo que debería ser. La tarifa
oficial se carga aparte y solo sirve para comparar.

## 1. Zona

| Dato                                       | Para qué                             | Anota |
| ------------------------------------------ | ------------------------------------ | ----- |
| Punto central del área (ubicación del GPS) | Centro de la zona (`/admin/zones`)   |       |
| Radio que cubre el servicio (km)           | Las paradas dentro entran solas      |       |
| Moneda en que se cobra hoy (US$ o Bs.)     | Moneda de la zona                    |       |
| Hay paros o días sin servicio frecuentes   | Para pausar la zona y avisar a todos |       |

## 2. Paradas y terminales

Una fila por sitio donde la gente sube o baja (El Triunfo, Sierra Imataca, Los Castillos, Piacoa,
terminales, plaza, mercado, puerto…).

| Nombre que usa la gente | Sector o referencia | Ubicación (parada en el sitio, no a la vuelta) | Foto | Quién sabe más |
| ----------------------- | ------------------- | ---------------------------------------------- | ---- | -------------- |
|                         |                     |                                                |      |                |

- Párate **en el punto exacto** y comparte la ubicación desde el teléfono; así el mapa y «Usar mi
  ubicación» las ordenan bien.
- Usa el nombre que dice la gente, no el oficial, y solo uno por sitio.
- Se cargan en `/admin/stops`.

## 3. Tramos y tarifas reales

Una fila por tramo (el precio vale para los dos sentidos). Pregunta a **dos o tres conductores**
distintos; si no coinciden, anota ambos valores.

| Desde | Hasta | Tipo (bus, por puesto, taxi, mototaxi, lancha) | Precio que cobran | Moneda | Recargos (noche, lluvia, pago móvil, equipaje) | Tiempo de viaje |
| ----- | ----- | ---------------------------------------------- | ----------------- | ------ | ---------------------------------------------- | --------------- |
|       |       |                                                |                   |        |                                                |                 |

- Cada cuánto cambian el precio y quién lo decide.
- Si aceptan **pago móvil** o solo efectivo, y cuánto piden de más por pagar así.
- Taxis y motos: se cargan por tramo (dos paradas de la zona), en los dos sentidos.

## 4. Tarifa oficial

| Dato                                             | Anota |
| ------------------------------------------------ | ----- |
| Documento que la fija (ordenanza, gaceta, fecha) |       |
| Valor por tramo y tipo de vehículo, en dólares   |       |
| Quién la actualiza cada mes y dónde se publica   |       |

Se carga en `/admin/official-fares`. Pide una **copia o foto** del documento.

## 5. Horarios y salidas

| Línea o ruta | Primera salida | Última salida | Cada cuánto (o «cuando se llena») | Días que no sale | Paradas intermedias |
| ------------ | -------------- | ------------- | --------------------------------- | ---------------- | ------------------- |
|              |                |               |                                   |                  |                     |

- Salida **fija** (hora) o **abierta** (cuando se llena): decide si es boleto con asiento o abierto.
- Cuántos puestos tiene cada vehículo y si llevan carga o equipaje.
- Si hay tramos por **marea** o por embarcación, anota el horario por temporada.

## 6. Líneas y conductores

| Dato                                                                               | Anota |
| ---------------------------------------------------------------------------------- | ----- |
| Líneas o cooperativas (nombre, responsable, teléfono)                              |       |
| ¿Quiere unirse la línea o son independientes?                                      |       |
| Conductores dispuestos al piloto (nombre, teléfono, tiene Android, tiene correo)   |       |
| Placa, marca, color y puestos de cada vehículo                                     |       |
| Quién cobra en cada línea y a qué cuenta (**solo en persona**, nunca por WhatsApp) |       |

- Un conductor **sin correo** entra con código del personal (`/admin/independent-codes`); lleva su
  cédula y los documentos (cédula, licencia, certificado médico, papeles del vehículo) para la
  revisión **en persona**.
- Anota si el conductor tiene datos y señal en su recorrido: define si usará el modo sin señal.

## 7. Señal y teléfonos

| Dato                                                        | Anota |
| ----------------------------------------------------------- | ----- |
| Tramos sin señal de datos (dónde se pierde y por cuánto)    |       |
| Operadoras que funcionan mejor                              |       |
| Teléfonos de los conductores: modelo y versión de Android   |       |
| Quién puede ayudar a instalar la app (persona de confianza) |       |

## 8. Seguridad y atención

| Dato                                                                   | Anota |
| ---------------------------------------------------------------------- | ----- |
| Quién atiende el SOS y los reclamos, en qué horario y desde qué número |       |
| Contacto de la alcaldía o tránsito local para tarifas y denuncias      |       |
| Zonas o horas que la gente evita por seguridad                         |       |

## Después del campo

1. Carga zona, paradas, tarifas oficiales y rutas (pasos 1 a 4 de arriba).
2. Revisa en el mapa que cada parada cae donde debe; corrige las que no.
3. Haz una búsqueda de prueba entre cada par de paradas: debe salir precio y horario.
4. Sigue el [guion del piloto](piloto-suburbano.md).
