# Diseño VenRuta en VTP

VTP adopta el diseño del prototipo VenRuta (repositorio `rutaven`) en la web y en las dos apps móviles.
Solo cambia la **apariencia**: nombres, textos, rutas y lógica de VTP no se tocan.

## Comparación

|         | VenRuta                                                                    | VTP (antes)                                           |
| ------- | -------------------------------------------------------------------------- | ----------------------------------------------------- |
| Alcance | Maqueta con datos de ejemplo, sin backend                                  | Plataforma real (API, pagos, notificaciones, offline) |
| Web     | Next 14, Tailwind 3, Radix, colores HSL                                    | Next 16, Tailwind 4, shadcn «neutral» (gris)          |
| Colores | Azul `#2563EB` (acciones), navy `#14213D`, teal `#0F766E`, fondo `#F8FAFC` | Blanco y negro                                        |
| Apps    | Cabeceras y portada navy, botones teal                                     | Cabecera del sistema, botones negros                  |
| Extra   | Header fijo con menú, hero, tarjetas de estadísticas                       | Cabecera mínima                                       |

## Cómo está hecho

- **Web:** los colores son variables CSS en `apps/web/src/app/globals.css` (claro y oscuro). Más escalas
  `navy`, `teal`, `success`, `warning` (`bg-navy`, `text-teal-600`…). El botón `accent` es el teal de marca.
  `accent` como variable sigue siendo el gris de los _hover_ (como en shadcn).
- **Apps:** una sola paleta en `packages/mobile-core/src/ui/theme.ts` (`useColors`), con `brand` (navy) para
  cabeceras. En las apps los botones principales son teal (como VenRuta móvil) y en la web azul (como
  VenRuta web).
- Nada de colores sueltos en las pantallas: se usan los tokens.

## Plan por PR

1. **Base de diseño** (colores web y apps, cabeceras navy, marca en la cabecera pública).
2. **Web pública:** cabecera fija con menú y versión móvil, pie, portada con bloque de búsqueda.
3. **Portal y admin:** barra lateral, tarjetas de estadísticas, insignias de estado.
4. **Apps:** portada navy con tarjetas de opciones (pasajeros) y panel del día (transportistas).
5. **Cierre:** revisión de contraste (claro/oscuro), capturas, guías de usuario si cambian pantallas.

Cada PR pasa `pnpm check`, `pnpm build` y los 5 chequeos de GitHub Actions antes de unirse a `main`.
