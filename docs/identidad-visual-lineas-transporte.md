# Identidad visual de las líneas de transporte

La interfaz utiliza un símbolo vectorial por tipo de organización:

| Tipo                 | Recurso                               | Uso                |
| -------------------- | ------------------------------------- | ------------------ |
| Empresa de autobuses | `apps/web/public/logos/buses.svg`     | Líneas de buses    |
| Línea de taxis       | `apps/web/public/logos/taxis.svg`     | Taxis y por puesto |
| Línea de mototaxis   | `apps/web/public/logos/mototaxis.svg` | Motocicletas       |

## Integración

- Web: `OrganizationLogo` centraliza el recurso, el tamaño y el texto accesible.
- Búsqueda: cada salida usa el tipo real de su operador; los itinerarios con transbordo muestran el logo de cada tramo.
- Catálogo y páginas públicas: las fichas de empresa y ruta muestran la marca de su categoría.
- Reserva y documentos: el encabezado de la reserva y el boleto imprimible/PDF repiten la identidad de la línea.
- App de pasajeros: resultados y detalle de la reserva muestran un distintivo visual equivalente según el tipo de organización.

Estos son símbolos predeterminados por categoría, no marcas comerciales atribuidas a empresas reales. La arquitectura deja el mapeo centralizado para añadir logos particulares de cada operador cuando exista un flujo de carga y moderación de imágenes.
