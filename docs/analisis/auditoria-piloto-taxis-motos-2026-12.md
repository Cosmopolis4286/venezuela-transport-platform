# Auditoría del piloto de taxis y mototaxis en Casacoima (2026-12-08)

Revisión de código hecha por el asistente sobre el recorrido completo de un taxi o mototaxi: pedido
del pasajero (app, WhatsApp y enlace), oferta a los conductores, aceptación, recogida, SOS,
cierre, calificaciones, pagos y datos guardados en los teléfonos. Complementa las auditorías
[previa al piloto](auditoria-piloto-2026-12.md), [de las apps](auditoria-apps-2026-12.md) y
[de independientes](auditoria-independientes-2026-12.md). **No** es un pentest: no se instaló
nada en un teléfono real, no se probó carga ni se atacó un servidor desplegado.

**Veredicto:** no se encontró ningún hallazgo crítico (fuga masiva de datos, acceso a datos
ajenos, secretos expuestos). Hay **dos medios abiertos** que conviene resolver o aceptar a
conciencia antes de abrir (tabla 3) y dos medios corregidos en este cambio (tabla 1).

## 1. Corregido en este cambio

| Hallazgo                                                                                                                                                                                                                                                                              | Riesgo | Corrección                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Un vehículo **sin ningún registro de póliza RCV** podía tomar viajes de taxi y moto: solo se bloqueaba la póliza vencida. En las líneas que registran sus propios carros nada obligaba a cargar la póliza, justo el riesgo legal (pasajero herido en un carro sin seguro) del ADR-072 | Medio  | Ahora no registrar la póliza equivale a no tenerla: `VEHICLE_INSURANCE_EXPIRED` al aceptar. El personal de la línea debe cargar la RCV de cada vehículo antes de abrir (ver 3) |
| La app de pasajeros guardaba «Mi ruta de siempre» (paradas buscadas) en un archivo que **no se borraba** al cerrar sesión, borrar la cuenta ni entrar otra cuenta: el siguiente usuario de un teléfono compartido veía a dónde iba el anterior                                        | Medio  | Se borra junto con los boletos guardados en esos tres casos                                                                                                                    |
| Al borrar la cuenta quedaban el nivel y el historial de niveles del conductor (ADR-075), ligados a la cuenta anonimizada                                                                                                                                                              | Bajo   | `DELETE /me` los elimina                                                                                                                                                       |

## 2. Revisado y correcto

- **Sin secretos en el repositorio**: ningún `.env`, llave, certificado ni token (búsqueda de
  patrones de llaves y archivos sensibles). Las únicas variables públicas son las URL de la API y
  de la web.
- **Producción exige configuración segura al arrancar**: sin `console` para códigos, mensajes ni
  avisos; sin pagos ni pagos a conductores simulados; sin `CORS` comodín; secreto y clave de base
  de datos distintos de los de ejemplo. Los registros ocultan credenciales y no guardan cuerpos
  de peticiones.
- **Cabeceras**: `helmet` en la API; CSP sin marcos, `X-Frame-Options`, `nosniff` y política de
  referencia en la web. Las páginas de seguimiento y de viaje compartido no se indexan.
- **WhatsApp**: el webhook valida la firma HMAC de Meta sobre el cuerpo exacto con comparación en
  tiempo constante y la verificación inicial usa un token propio. Responde 200 aunque falle el
  trabajo (Meta no reintenta) y registra cada mensaje una sola vez.
- **Enlaces de seguimiento y de viaje compartido**: 144 bits aleatorios, formato validado, el de
  seguimiento caduca a los 7 días y el compartido horas después de terminar. Muestran solo el
  nombre de pila del conductor, la placa y la posición; nunca teléfonos ni apellidos.
- **Quién ve qué**: el teléfono del pasajero llega al conductor solo **después de aceptar**; antes
  ve nombre de pila, calificación, dirección y distancia. El pasajero ve el teléfono del
  conductor solo si está verificado. Cada paso del conductor (recoger, terminar, soltar) exige ser
  el conductor asignado; el pasajero solo opera sus propios viajes (`404` en otro caso).
- **Carreras entre conductores**: el primero que acepta gana (actualización condicionada al
  estado); el código de recogida de los paquetes de viajes se bloquea tras los intentos fallidos.
- **Ubicación del conductor**: solo en línea, solo la última posición, se borra al desconectarse y
  caduca; el mapa público la retrasa (ADR-063) y no muestra datos personales.
- **Herramientas del conductor** (gastos, mantenimiento, odómetro, ADR-076): todas las consultas
  filtran por el usuario y se borran con la cuenta.
- **Dependencias**: `pnpm audit --prod` da 33 avisos (1 crítico, 12 altos); **todos** están en
  `@expo/cli` (herramienta de compilación de la app de pasajeros: `cross-spawn`, `node-forge`,
  `ws`, `glob`, `minimatch`, `terser`) y ninguno llega al servidor ni al teléfono.
- **Acceso por ruta**: una prueba recorre todas las rutas y falla si alguna no declara quién
  puede usarla; pasa.

## 3. Abierto antes de abrir el piloto

| Hallazgo                                                                                                                                                                                                                                                                                                                             | Riesgo            | Qué hacer                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **No hay forma de bloquear una cuenta.** Un pasajero (o un invitado, que se crea sin datos) que pide viajes falsos o insulta a los conductores no se puede apartar: solo se puede esperar a que venzan sus solicitudes. Un invitado puede además escribir cualquier número como teléfono de contacto y un conductor que acepta lo ve | Medio             | Construir «Bloquear cuenta» en el panel (cierra sesiones, impide pedir viajes y reservar, queda en la auditoría). Mientras tanto: el equipo de soporte vigila las primeras semanas y los conductores reportan por WhatsApp de soporte |
| Los vehículos que **ya existen** en las líneas no tienen póliza cargada: con la corrección de arriba **no podrán tomar viajes** hasta que se registre                                                                                                                                                                                | Medio (operativo) | Antes del piloto, cada línea carga la RCV de cada carro y moto (`Vehículos → Documentos → Seguro`) y el equipo lo comprueba                                                                                                           |
| El conductor **cotiza solo el precio** de los viajes de terminal y cobra en efectivo: puede declarar menos para pagar menos comisión. Los tramos con tarifa fija no tienen este problema                                                                                                                                             | Medio (negocio)   | Usar tarifas fijas por tramo en el piloto, comparar tarifas con los pasajeros que califican y revisar viajes con tarifa muy baja en el reporte                                                                                        |
| Los límites de peticiones cuentan por IP y las redes móviles comparten IP; el alta de invitados (10 por minuto por IP) no tiene tope diario                                                                                                                                                                                          | Bajo a medio      | Ver los valores recomendados en la [guía de lanzamiento](../deployment/launch-guide.md); no se puso un tope diario por IP porque bloquearía a usuarios legítimos de una misma operadora el día del lanzamiento                        |
| El enlace de seguimiento de WhatsApp sigue mostrando la dirección y la placa hasta 7 días después de pedir el viaje, también ya terminado                                                                                                                                                                                            | Bajo              | Aceptable para el piloto; si se quiere, reducirlo a unas horas después de terminar                                                                                                                                                    |
| Nada se probó en teléfonos reales (permisos, avisos con la app cerrada, ubicación, mapa, modo sin señal, compilación firmada); no hay pentest ni copia de seguridad restaurada en un servidor real; los textos legales son borradores sin revisión de abogado                                                                        | Alto (piloto)     | Ensayar el guion del piloto en 2 o 3 teléfonos Android baratos, restaurar una copia y hacer revisar los textos legales antes de abrir                                                                                                 |

## 4. Cómo se verificó

`pnpm check` (lint, tipos, pruebas), `pnpm build`, migraciones sobre base limpia y las pruebas e2e
completas contra PostgreSQL con PostGIS, incluida la prueba nueva que exige la póliza para aceptar
un viaje.
