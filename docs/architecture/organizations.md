# Organizaciones, roles e invitaciones

Implementado en `apps/api/src/modules/organizations`. Los contratos (tipos, roles, matriz de
permisos) están en `packages/shared-types/src/api/organizations.ts`, compartidos para que las apps
puedan ocultar las acciones que un rol no puede hacer. **La API es el único lugar donde se aplican
los permisos.**

## Tipos de organización y roles

| Rol            | Etiqueta             | Empresa de autobuses |  Línea de taxis  | Línea de mototaxis |  Terminal  |
| -------------- | -------------------- | :------------------: | :--------------: | :----------------: | :--------: |
| `owner`        | Dueño                |          ✅          |        ✅        |         ✅         |     ✅     |
| `admin`        | Administrador        |          ✅          |        ✅        |         ✅         |     ✅     |
| `dispatcher`   | Despachador          |      ✅ salidas      | ✅ asigna viajes |     ✅ salidas     | ✅ andenes |
| `ticket_agent` | Taquillero           |          ✅          |        —         |         —          |     —      |
| `driver`       | Conductor            |          ✅          |        ✅        |         ✅         |     —      |
| `inspector`    | Inspector de boletos |          ✅          |        —         |         —          |     ✅     |
| `accountant`   | Contador             |          ✅          |        ✅        |         ✅         |     ✅     |
| `supervisor`   | Supervisor           |          ✅          |        —         |         —          |     ✅     |

El **contador** maneja el dinero de la empresa (saldo, liquidaciones, cobros, reembolsos y
reportes de ventas) sin operar viajes ni gestionar personal. El **supervisor** es el jefe de patio
o de terminal: despacha, valida boletos y ve la ocupación y el equipo, sin dinero ni rutas.

Las **líneas de mototaxis** (`moto_line`, ADR-035) solo publican rutas **suburbanas** de moto:
cada salida es una moto con **un pasajero**, sin mapa de puestos (`MOTORCYCLE_ONE_PASSENGER`), y
no tienen tablero de taxis de terminal. Qué servicios y tipos de vehículo usa cada tipo de
organización está en `SERVICES_BY_ORGANIZATION_TYPE` y `TRANSPORT_MODES_BY_ORGANIZATION_TYPE`.

Un rol por persona en cada organización. Una persona puede pertenecer a varias organizaciones.

## Permisos

| Permiso                                                                      | owner | admin | dispatcher | ticket_agent | driver | inspector | accountant | supervisor |
| ---------------------------------------------------------------------------- | :---: | :---: | :--------: | :----------: | :----: | :-------: | :--------: | :--------: |
| `organization.manage`                                                        |  ✅   |  ✅   |            |              |        |           |            |            |
| `members.view`                                                               |  ✅   |  ✅   |     ✅     |              |        |           |            |     ✅     |
| `members.manage` (invitar, cambiar roles, quitar)                            |  ✅   |  ✅   |            |              |        |           |            |            |
| `operations.dispatch`                                                        |  ✅   |  ✅   |     ✅     |              |        |           |            |     ✅     |
| `routes.manage` (rutas, tarifas, horarios, tasas)                            |  ✅   |  ✅   |            |              |        |           |            |            |
| `fleet.manage` (mapas de puestos)                                            |  ✅   |  ✅   |            |              |        |           |            |            |
| `bookings.view` (viajes y lista de pasajeros)                                |  ✅   |  ✅   |     ✅     |      ✅      |        |    ✅     |     ✅     |     ✅     |
| `tickets.sell`                                                               |  ✅   |  ✅   |            |      ✅      |        |           |            |            |
| `tickets.validate` (escanear boletos)                                        |  ✅   |  ✅   |            |              |   ✅   |    ✅     |            |     ✅     |
| `trips.drive`                                                                |  ✅   |       |            |              |   ✅   |           |            |            |
| `reports.view` (ocupación; ventas también pide `finance.view`)               |  ✅   |  ✅   |     ✅     |              |        |           |     ✅     |     ✅     |
| `finance.view` (saldo y liquidaciones)                                       |  ✅   |  ✅   |            |              |        |           |     ✅     |            |
| `finance.manage` (cuentas, verificar pagos y reembolsos si cobra la empresa) |  ✅   |  ✅   |            |              |        |           |     ✅     |            |

Reglas además de la matriz:

- Solo un **dueño** puede invitar, ascender, degradar o quitar a un dueño **o a un
  administrador**. Un administrador gestiona al personal operativo (despachador, taquillero,
  conductor, inspector), nunca a sus pares (`MANAGE_ADMINS_OWNER_ONLY`).
- Una organización siempre conserva **al menos un dueño** (se verifica dentro de la misma
  transacción).
- Los roles deben existir para el tipo de organización (no hay `ticket_agent` en una línea de
  taxis).

### Proteger una ruta en un módulo nuevo

```ts
@Post(':organizationId/departures')
@RequireOrganizationAccess('operations.dispatch')
create(@CurrentOrganization() access: OrganizationAccess) { … }
```

Quien no es miembro recibe **404** (no se revela que la organización existe); los miembros sin el
permiso reciben **403**. Si la ruta va en el controlador, el permiso de la ruta manda y, si no
tiene, vale el del controlador.

Los permisos operativos (`operations.dispatch`, `tickets.sell`, `tickets.validate`,
`trips.drive`) solo cambian algo en una organización `active`: en otro estado el mismo guard
responde **409 `ORGANIZATION_NOT_ACTIVE`** a todo lo que no sea lectura (GET). Las rutas fuera
de `/organizations/:id` (por ejemplo `/me/driving`, aceptar un taxi) filtran ellas mismas por
`organizations.status = 'active'`.

En el portal web, cada página de una sección pide `requireOrganizationPermission(id, permiso)`
(`apps/web/src/lib/server/organization-access.ts`) antes de pedir datos: quien no es miembro ve
404 y quien no tiene el permiso vuelve al panel de la organización con un aviso. La API vuelve a
comprobar todo en cada llamada.

## Ciclo de vida

```
registrar (cualquier usuario con sesión, queda como dueño)
   └─▶ pending_review ──approve──▶ active ──suspend──▶ suspended ──approve──▶ active
             └──reject──▶ rejected ──approve──▶ active
```

Mientras está en `pending_review`, el dueño puede completar el perfil, invitar al personal y
preparar flota y rutas en borrador, pero las operaciones (vender y validar boletos, despachar,
conducir, ventas en efectivo, publicar rutas) quedan bloqueadas hasta que un revisor de la
plataforma la apruebe. Una organización `suspended` o `rejected` conserva la lectura y nada más. Rechazar o suspender exige notas, que el dueño puede ver. Una persona
puede tener como máximo 5 organizaciones esperando revisión a la vez.

## Invitaciones

1. Un dueño o administrador invita por **correo o teléfono** con un rol
   (`POST /organizations/:id/invitations`).
2. Se le avisa ([notifications.md](notifications.md)): por correo a esa dirección si la invitaron
   por correo, y por push y correo si ya tiene ese contacto verificado; por teléfono sin cuenta
   todavía no (no hay SMS). La persona invitada inicia sesión con ese correo o teléfono — iniciar
   sesión con código lo verifica — y ve la invitación en `GET /me/invitations`.
3. `POST /me/invitations/:id/accept` crea la membresía; `/decline` la rechaza.

El personal de una organización entra **solo por invitación** suya: las organizaciones no
aparecen en ningún buscador público ni reciben solicitudes. Las solicitudes (KYC) son solo para los
conductores independientes, que entran a la línea de la plataforma ([onboarding.md](onboarding.md),
ADR-039).

Las invitaciones solo se emparejan con los contactos **verificados** de la persona invitada, así
que un mensaje reenviado o una dirección sin verificar no le sirven a nadie más. Vencen a los 7
días; existe como máximo una invitación pendiente por persona en cada organización; los
administradores pueden revocar las pendientes.

Los conductores y operadores que no fueron invitados pueden enviar una solicitud con sus
documentos para la revisión KYC ([onboarding.md](onboarding.md)).

## Personal de la plataforma

Los usuarios pueden tener un rol de plataforma. Igual que en las empresas, cada rol tiene una
lista de permisos (`PLATFORM_ROLE_PERMISSIONS`) y cada ruta de administración pide uno con
`@RequirePlatformPermission(permiso)`; la web de administración muestra a cada rol solo sus
secciones (`requirePlatformPermission` en `apps/web/src/lib/server/session.ts`).

| Permiso de plataforma                                                                              | admin | reviewer | finance | support |
| -------------------------------------------------------------------------------------------------- | :---: | :------: | :-----: | :-----: |
| `organizations.view` (cola de empresas)                                                            |  ✅   |    ✅    |   ✅    |   ✅    |
| `organizations.review` (aprobar, rechazar, suspender)                                              |  ✅   |    ✅    |         |         |
| `applications.view` (cola KYC, sin cédula ni documentos)                                           |  ✅   |    ✅    |         |   ✅    |
| `applications.review` (abrir la solicitud y sus documentos)                                        |  ✅   |    ✅    |         |         |
| `network.view` (zonas y paradas)                                                                   |  ✅   |    ✅    |   ✅    |   ✅    |
| `network.manage` (crear y editar paradas)                                                          |  ✅   |    ✅    |         |         |
| `zones.manage` (dónde vende la plataforma)                                                         |  ✅   |          |         |         |
| `bookings.search` (buscar una reserva por código)                                                  |  ✅   |    ✅    |   ✅    |   ✅    |
| `taxi.assist` (taxis por WhatsApp)                                                                 |  ✅   |    ✅    |         |   ✅    |
| `finance.manage` (pagos, cuentas, tasas, liquidaciones, pagos a empresas, reembolsos, facturación) |  ✅   |          |   ✅    |         |
| `products.manage` (paquetes de viajes)                                                             |  ✅   |          |         |         |
| `metrics.view` (métricas de la plataforma)                                                         |  ✅   |          |   ✅    |         |
| `goals.view` (ver las metas de la plataforma, ADR-304)                                             |  ✅   |          |   ✅    |         |
| `goals.manage` (crear, cambiar y borrar metas)                                                     |  ✅   |          |         |         |
| `independents.manage` (líneas de independientes, ADR-039)                                          |  ✅   |          |         |         |
| `kyc.configure` (qué documentos se pueden dispensar y por cuánto tiempo, ADR-072)                  |  ✅   |          |         |         |
| `safety.manage` (alertas de emergencia de los viajes, ADR-043)                                     |  ✅   |          |         |   ✅    |

No hay un endpoint HTTP para otorgar un rol de plataforma; alguien con acceso a la base de datos
ejecuta:

```bash
pnpm platform:grant --email persona@example.com --role admin      # o reviewer | finance | support | none
pnpm platform:grant --phone 0414-1234567 --role support
```

La persona debe haberse registrado antes. Cola de revisión:
`GET /admin/organizations?status=pending_review`; decisión: `POST /admin/organizations/:id/review`
con `approve | reject | suspend` (+ `notes`).

## Endpoints (`/api/v1`)

| Método y ruta                                                                   | Quién                                                          |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `POST /organizations`                                                           | Cualquier usuario con sesión                                   |
| `GET /me/organizations`                                                         | Usuario con sesión: sus membresías con rol y permisos          |
| `GET /organizations/:id`                                                        | Cualquier miembro                                              |
| `PATCH /organizations/:id`                                                      | `organization.manage`                                          |
| `GET /organizations/:id/members`                                                | `members.view`                                                 |
| `PATCH/DELETE /organizations/:id/members/:userId`                               | `members.manage`                                               |
| `POST/GET /organizations/:id/invitations`, `DELETE …/invitations/:invitationId` | `members.manage`                                               |
| `GET /me/invitations`, `POST /me/invitations/:id/accept` · `/decline`           | La persona invitada                                            |
| `GET /admin/organizations`, `POST /admin/organizations/:id/review`              | `organizations.view` / `organizations.review` de la plataforma |

Eventos de auditoría: `organization.created`, `.updated`, `.approved`, `.rejected`, `.suspended`,
`.member_role_changed`, `.member_removed`, `.invitation_created`, `.invitation_revoked`,
`.invitation_accepted`, `.invitation_declined`.
