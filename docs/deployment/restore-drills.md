# Registro de pruebas de restauración

Una copia que nunca se restauró no es una copia. Cada mes (y después de cualquier cambio en la base de
datos que se salga de lo normal) ejecuta `restore-check.sh` con la copia más reciente
([procedimiento](backups.md)) y anota aquí el resultado. Una restauración real también va aquí.

| Fecha | Copia probada | Quién | Resultado | Duración | Notas |
| ----- | ------------- | ----- | --------- | -------- | ----- |
|       |               |       |           |          |       |

**Cómo llenarlo.** Resultado: `Restore check OK` o el error. Duración: de descifrar a ver los conteos
(sirve para estimar el tiempo de recuperación real). Notas: cuántos usuarios, reservas y documentos
mostró la prueba y cualquier cosa rara.

**Antes de abrir al público** haz la primera prueba completa: copia nocturna real → `restore-check.sh` →
`restore.sh` en un VPS de prueba → entrar al portal con los datos restaurados.
