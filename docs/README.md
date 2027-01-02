# Documentación de VTP

Por dónde empezar según lo que necesites.

## Para usar la plataforma

- [Guía del pasajero](guides/pasajeros.md): comprar, pagar, cancelar, pedir un taxi.
- [Guía para empresas](guides/empresas.md): portal, rutas, despacho, taxis, liquidaciones.
- [Incorporar una empresa](guides/incorporar-una-empresa.md): hoja para el dueño y lista de «qué traer».
- [Acuerdo de piloto](guides/acuerdo-de-piloto.md): borrador para una empresa nueva (revisión legal pendiente).
- [Guía para conductores e inspectores](guides/conductores.md): app de transportistas.
- [Guion del piloto suburbano](guides/piloto-suburbano.md): la prueba con gente real antes de abrir.
- [Levantamiento de datos en Casacoima](guides/levantamiento-casacoima.md): qué anotar en campo antes del piloto.
- [Atención por WhatsApp](guides/whatsapp-soporte.md): mensajes automáticos, respuestas rápidas y qué hacer en cada caso.
- [WhatsApp automático](guides/whatsapp-automatico.md): el bot del menú, taxis y motos por chat y avisos; cómo conectarlo con Meta.
- [Telegram](guides/telegram.md): conectar el bot a las apps, qué hace para pasajeros y conductores y cómo activarlo (BotFather y webhook).
- [Manual de administración](guides/administracion.md): revisiones, políticas, pagos a empresas,
  reembolsos.
- [Glosario](glossary.md).

## Documentos legales

- [Documentos legales](legal/README.md): términos, privacidad, reembolsos, condiciones para
  empresas, cookies y registros internos (borradores pendientes de revisión de un abogado).

## Estado y decisiones

- [Progreso y hoja de ruta](roadmap.md): qué funciona, qué sigue, decisiones pendientes y lo que
  no se puede deshacer fácil.
- [Decisiones de arquitectura (ADR)](architecture/decisions.md).
- [Registro de cambios](../CHANGELOG.md).
- [Casacoima: transporte y auditoría](analisis/casacoima-2026-11.md): el contexto de El Triunfo y Sierra Imataca y lo que le falta a la plataforma para el piloto.
- [Auditoría del Delta (dic. 2026)](analisis/auditoria-delta-amacuro-2026-12.md): qué mejoras faltan para Casacoima, San Félix, Tucupita y el Delta, y cómo hacerlas rentables.
- [Auditoría del portal web (ene. 2027)](analisis/auditoria-portal-web-2027-01.md): qué hay que hacer antes de abrir la web al público (bloqueantes, importantes) y qué se corrigió.
- [Auditoría previa al piloto](analisis/auditoria-piloto-2026-12.md): fugas de datos revisadas, lo corregido y lo que sigue abierto antes de abrir en Casacoima.
- [Qué falta con conductores independientes o línea propia](analisis/auditoria-independientes-2026-12.md): bloqueantes, el hueco de los conductores sin correo, decisiones de negocio y guion del piloto de taxis y motos.
- [Auditoría de rendimiento de las apps móviles](analisis/auditoria-rendimiento-apps-moviles-2026-12.md): fugas, cuellos de botella y mejoras de las dos apps, lo corregido y lo que se recomienda medir.
- [Revisión de las apps móviles](analisis/auditoria-apps-2026-12.md): posibles fugas en las apps de pasajeros y transportistas, lo corregido y lo que falta comprobar en un teléfono real.
- [Auditoría del piloto de taxis y motos](analisis/auditoria-piloto-taxis-motos-2026-12.md): lo corregido, lo revisado y lo que sigue abierto antes de abrir en Casacoima.

## Arquitectura

- [Visión general](architecture/overview.md) · [Modelo de datos](architecture/data-model.md)
- [Autenticación](architecture/authentication.md) ·
  [Organizaciones y roles](architecture/organizations.md) ·
  [Solicitudes KYC](architecture/onboarding.md)
- [Red: paradas, rutas, tarifas, horarios](architecture/network.md) ·
  [Flota: mapas de puestos y vehículos](architecture/fleet.md)
- [Reservas](architecture/bookings.md) · [Pagos y boletos](architecture/payments.md) ·
  [Liquidaciones y reembolsos](architecture/settlements.md) ·
  [Facturación y libros fiscales](architecture/fiscal.md)
- [Transporte suburbano: tipos de vehículo, mototaxis, paquetes de viajes y taxi o moto por tramo](architecture/suburban.md)
- [Despacho](architecture/dispatch.md) · [Taxis](architecture/taxis.md) ·
  [Notificaciones](architecture/notifications.md) · [Reportes](architecture/reports.md)
- [Portal web](architecture/web-portal.md) · [Apps móviles](architecture/mobile-apps.md) ·
  [Idiomas](architecture/i18n.md)

## Desarrollo

- [Instalación local](development/local-setup.md) · [Docker](development/docker.md) ·
  [Variables de entorno](development/environment-variables.md)
- [Pruebas](development/testing.md) · [Probar en Android](development/android-testing.md)
- [Flujo del repositorio](development/repository-workflow.md) ·
  [Runner de CI propio](development/self-hosted-runner.md)
- [Diseño VenRuta (plan por PR)](development/diseno-venruta.md)

## Despliegue

- [Guía de lanzamiento de la v1](deployment/launch-guide.md) ·
  [Preparación del VPS](deployment/vps-preparation.md) · [Monitoreo](deployment/monitoring.md) ·
  [Copias de seguridad](deployment/backups.md) ·
  [Resistencia y resiliencia](deployment/resilience.md) ·
  [Prueba de carga y ensayo de recuperación](deployment/load-and-recovery.md) ·
  [Revisión de seguridad](deployment/security-review.md)
