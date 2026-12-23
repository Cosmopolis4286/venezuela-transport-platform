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

## Plan por PR (primera ronda: colores y cabeceras)

1. **Base de diseño** (colores web y apps, cabeceras navy, marca en la cabecera pública).
2. **Web pública:** cabecera fija con menú y versión móvil, pie, portada con bloque de búsqueda.
3. **Portal y admin:** barra lateral, tarjetas de estadísticas, insignias de estado.
4. **Apps:** portada navy con tarjetas de opciones (pasajeros) y panel del día (transportistas).
5. **Cierre:** revisión de contraste (claro/oscuro), capturas, guías de usuario si cambian pantallas.

Cada PR pasa `pnpm check`, `pnpm build` y los 5 chequeos de GitHub Actions antes de unirse a `main`.

## Contraste (revisado)

VenRuta declara el azul `#2563EB` pero su valor HSL real es `#3C83F6` (texto blanco encima: 3,6:1, no
pasa AA). VTP usa el azul declarado (`hsl(221 83% 53%)`, 5,2:1). El gris de apoyo se oscureció un poco
(4,5:1). Resto de pares medidos: blanco sobre teal 5,5:1, blanco sobre el rojo de error 6,7:1, teal claro
sobre navy 7,1:1, texto oscuro sobre el teal claro del modo oscuro de las apps 6,9:1.

## Colores de la marca (ADR-118)

Los colores de la marca (referencia: pegatinas y termos de «Orivana · Cada destino, más cerca.») son
azul marino, azul cielo y naranja. Reemplazan a los de VenRuta en la web y en las dos apps:

| Uso                          | Color                                  | Dónde                                       |
| ---------------------------- | -------------------------------------- | ------------------------------------------- |
| Acciones y enlaces (primary) | Azul de marca `#0E308E`                | web `--primary`, apps `primary`             |
| Cabeceras y bandas (navy)    | Azul marino `#0A2260`                  | `bg-navy`, apps `brand`, fondo de iconos    |
| Acento (token `teal`)        | Azul cielo `#0271AD`                   | `bg-teal`, `text-teal-*`                    |
| Acento de marca              | Naranja `#F36E04` (token `orange`)     | punto de la marca; nunca texto sobre blanco |
| Modo oscuro                  | Azul cielo claro `#4DA3E6`, texto navy | web `.dark`, apps `dark`                    |

Contraste medido: blanco sobre `#0E308E` 11,5:1; blanco sobre `#0A2260` 14,9:1; blanco sobre
`#0271AD` 5,3:1. El azul cielo exacto del logo (`#0287C9`) da 3,9:1 con texto blanco y no pasa AA,
por eso el token con texto encima es `#0271AD`. El naranja (3:1 con blanco) solo se usa como adorno.
El nombre del token `teal` se conserva para no tocar decenas de clases; su valor es el azul cielo.

## Pendiente

- Capturas de pantalla antes/después con la API local (el sandbox de CI no la tiene).
- Probar las apps en un teléfono real con Expo Go.
- Tarjetas de estadísticas en el portal y menú lateral: no se copiaron para no mover pantallas que
  los usuarios ya conocen; se pueden hacer después si se piden.

## Ronda 2: toda la interfaz de VenRuta (VTP solo pone la lógica)

Pedido: usar de VenRuta los componentes, los paneles, la estructura y los _layouts_, no solo los colores.
La lógica (API, sesión, acciones del servidor, permisos, i18n) es de VTP y no se toca.

| PR  | Contenido                                                                                                                                                                                                                                                  |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A   | **Kit de componentes**: avatar, badge, button, card (con cabecera/contenido/pie), checkbox, command, dialog, dropdown-menu, popover, select, separator, skeleton, tabs, toast, input, `lucide-react`. Las tarjetas actuales se envuelven en `CardContent`. |
| B   | **Layouts públicos**: `PublicHeader` con menú móvil, `PublicFooter`, `BrandLogo`; portada con _hero_ y secciones; páginas de búsqueda, ruta y línea.                                                                                                       |
| C   | **Acceso**: `AuthLayout` para inicio de sesión y verificación.                                                                                                                                                                                             |
| D   | **Portal de empresas**: estructura de `ProviderLayout` (barra lateral + panel), `PortalStat`, insignias de estado, pestañas.                                                                                                                               |
| E   | ✅ **Administración**: estructura de `TourismAdminLayout` (barra lateral con las secciones de VTP), tablas y paneles.                                                                                                                                      |
| F   | ✅ **Cuenta del pasajero** (`AccountLayout`) en la parte que VTP ya tiene (`/portal/account`).                                                                                                                                                             |
| G   | ✅ **Apps** (inicio de pasajeros): portada de VenRuta (tarjetas de opciones con ícono), buscador y listas con su estructura.                                                                                                                               |

Reglas: cada PR pasa `pnpm check`, `pnpm build` y los 5 chequeos; las URLs, textos traducibles y permisos
no cambian; lo que VenRuta no tiene (liquidaciones, facturación, taxis, etc.) usa los mismos componentes
con la estructura de sus paneles.

Notas técnicas: VenRuta usa Tailwind 3 y VTP Tailwind 4, así que se portan `container` y las animaciones
a `globals.css`. El `Select` nativo de VTP se mantiene en `ui/input` (los formularios de búsqueda
funcionan sin JavaScript); el `Select` de Radix de VenRuta está en `ui/select`.

## Paleta exacta de VenRuta (ADR-120)

La paleta de marca de ADR-118 se retiró: web y apps usan otra vez los colores, la fuente Inter y las fotos de VenRuta.

## Ronda 3: apps móviles de VenRuta del 15 dic (iconos, portada y tarjetas)

VenRuta renovó sus apps móviles: iconos Ionicons, portada con degradado, tarjetas con sombra suave y
flecha. En VTP, `@vtp/mobile-core` lo aplica a las dos apps a la vez:

- `OptionCard` recibe `icon` (nombre de Ionicons) en vez de una letra; lleva sombra, flecha `›` y efecto al presionar.
- `Hero` usa un degradado `brand` → `brandLight` (`expo-linear-gradient`).
- Tokens nuevos en `theme.ts`: `brandLight`, `primarySoft`, `faint`, y `useShadow()` (sin sombra en modo oscuro).
- Dependencias nuevas en las dos apps: `@expo/vector-icons`, `expo-linear-gradient`.

Animaciones y mapas (misma ronda):

- `CardReveal` y `PressableScale` (`@vtp/mobile-core`, `react-native-reanimated`): las listas (`ListScreen`) entran
  una tras otra y las tarjetas de opción se encogen al presionar. Siguen el ajuste «reducir movimiento» del teléfono.
- Mapa del trayecto en los resultados de búsqueda (app de pasajeros): botón «Ver el trayecto en el mapa» que
  muestra las dos paradas y una línea recta entre ellas (no es la carretera). Se pinta solo al pedirlo, para no
  cargar un mapa por cada tarjeta. Para eso `StopSummary` trae `latitude`/`longitude` (opcionales).

## Ronda 4: carga, listas vacías y conexión

- **Esqueletos en vez de «Cargando…»:** en las apps, `Skeleton`, `SkeletonCard` y `SkeletonList`
  (`@vtp/mobile-core`) reemplazan el círculo de carga en resultados, reservas, lista de espera, vías y
  paradas. En la web, `LoadingBlock` reemplaza el texto «Cargando…» de los 56 `Suspense`; los lectores de
  pantalla siguen oyendo «Cargando…».
- **Listas vacías con acción:** `EmptyState` (icono, título, ayuda y un botón). Se usa en Mis reservas
  (con «Buscar un viaje»), resultados sin salidas, lista de espera y estado de las vías.
- **Estado de la conexión:** `ConnectionBar` (`@react-native-community/netinfo`) en una franja al pie de las
  dos apps. Sin internet avisa; en la app de transportistas dice que lo que se anote se guarda y se envía
  al volver la señal, y muestra cuántos registros esperan en la cola (ADR-051) hasta que salen.
- Textos de la franja en es/en/pt-BR en `mobile-core/src/i18n/core-messages.ts`.

## Ronda 5: el boleto y el momento del pago (app de pasajeros)

- **Boleto a pantalla completa:** `TicketQr` muestra el QR junto al botón «Mostrar en pantalla completa»:
  QR grande sobre blanco (siempre, también en modo oscuro), con el nombre, el asiento y el PIN. Mientras está
  abierto la pantalla queda encendida (`expo-keep-awake`) y con el brillo al máximo (`expo-brightness`); al
  cerrar vuelve el brillo del pasajero. Está en Mi reserva, Mis boletos guardados y la consulta por código.
- **Pago confirmado:** si el pasajero está mirando su reserva y esta pasa de retenida a confirmada, aparece
  un check animado, el aviso «¡Pago confirmado!» y una vibración de éxito (`expo-haptics`) durante 8 segundos.
  Abrir una reserva que ya estaba confirmada no lo repite.
- Textos en es/en/pt-BR (`apps/passenger-mobile/src/i18n/messages.ts`).

## Ronda 6: vibración en la app de transportistas

`feedback('success' | 'warning' | 'error')` (`apps/transport-mobile/src/lib/feedback.ts`, `expo-haptics`) da
una vibración corta para que el conductor sepa cómo salió sin mirar la pantalla: un pulso de éxito al
validar un boleto que puede abordar y uno de error si no (usado, otro viaje, vencido); al tomar una carrera
de taxi y al registrar un cobro en efectivo (también guardado sin señal), y de error si falla. Un teléfono sin
vibrador queda en silencio.

## Ronda 7: gráficos en «Mi ganancia» y en los reportes

- **API:** `GET /me/profit` trae `byDay` (por día venezolano y moneda: lo que entró —plataforma, efectivo
  anotado y carreras por tu cuenta— y los gastos). Los días suman los totales (lo comprueba el e2e).
- **App de transportistas:** `BarChart` y `HBarList` en `@vtp/mobile-core` (sin librería de gráficos): «Lo que
  entró cada día» y las carreras por tu cuenta por medio de pago, en Mi ganancia.
- **Portal web:** `/portal/profit` con «Día por día» (ingresos y gastos, barras por día) y el desglose por
  medio de pago; los reportes de ventas de la empresa suman «Vendido por medio de pago».
