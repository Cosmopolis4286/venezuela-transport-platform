# Copias de seguridad

Scripts en [`infrastructure/backup`](../../infrastructure/backup). Sin servicios de pago: `pg_dump`,
cifrado con [age](https://age-encryption.org) y, si se quiere, copia a otro proveedor con `rclone`.

## Qué se guarda

| Archivo                       | Contenido                                            |
| ----------------------------- | ---------------------------------------------------- |
| `vtp-db-<fecha>.dump.age`     | La base de datos completa (`pg_dump -Fc`), cifrada   |
| `vtp-uploads-<fecha>.tar.age` | Los documentos KYC (volumen `api-uploads`), cifrados |

Se conservan **7 diarias, 4 semanales (domingo) y 6 mensuales (día 1)**. Los dos archivos deben
restaurarse juntos.

## Llaves (una sola vez, en tu computadora, no en el servidor)

```sh
age-keygen -o vtp-backup-key.txt          # LLAVE PRIVADA: guárdala fuera del servidor
age-keygen -y vtp-backup-key.txt > backup-recipients.txt   # llave pública
```

- Copia **solo** `backup-recipients.txt` al servidor (`/etc/vtp/backup-recipients.txt`, `chmod 600`).
- Guarda la llave privada en dos lugares seguros (gestor de contraseñas y una copia sin conexión).
  Sin ella las copias no se pueden abrir; con ella, cualquiera puede. Nunca en git.

## Copia nocturna en el servidor

```sh
sudo apt-get install -y age            # y rclone si se usa otro proveedor
sudo install -m 700 infrastructure/backup/backup.sh /usr/local/bin/vtp-backup
sudo install -m 700 infrastructure/backup/backup-status.sh /usr/local/bin/vtp-backup-status
```

`/etc/cron.d/vtp-backup` (03:15 hora del servidor):

```cron
15 3 * * * root VTP_BACKUP_RECIPIENTS=/etc/vtp/backup-recipients.txt VTP_BACKUP_DIR=/var/backups/vtp /usr/local/bin/vtp-backup >> /var/log/vtp-backup.log 2>&1
```

Variables:

| Variable                   | Por defecto                                                              | Para qué                                               |
| -------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------ |
| `VTP_BACKUP_RECIPIENTS`    | — (obligatoria)                                                          | Archivo con la llave pública de age                    |
| `VTP_BACKUP_DIR`           | `/var/backups/vtp`                                                       | Dónde quedan las copias                                |
| `VTP_COMPOSE`              | `docker compose -f /opt/vtp/compose.yml --env-file /etc/vtp/compose.env` | Cómo llegar a los contenedores                         |
| `VTP_BACKUP_UPLOADS`       | `1`                                                                      | `0` para no copiar los documentos KYC                  |
| `VTP_BACKUP_RCLONE_REMOTE` | vacío                                                                    | Por ejemplo `b2:vtp-backups`: copia fuera del servidor |

Una copia que solo está en el mismo servidor no protege de perder el servidor: configura
`VTP_BACKUP_RCLONE_REMOTE` con otro proveedor (muchos tienen un plan gratuito o de centavos al
mes para pocos GB) o descarga las copias periódicamente.

## Aviso si la copia falla o no corre

`backup.sh` puede avisar a un servicio gratuito de «latidos» (por ejemplo healthchecks.io: crea un
chequeo con periodo de 1 día y 2 horas de gracia, y que te escriba al correo o al teléfono):

```cron
VTP_BACKUP_HEARTBEAT_URL=https://hc-ping.com/<uuid>
```

Ping al terminar bien y a `<url>/fail` si algo falla; si el cron nunca corre, el servicio avisa por
la falta del latido. Además, `infrastructure/backup/backup-status.sh` revisa en el propio servidor
que la última copia tenga menos de 26 horas, que su suma de verificación (`.sha256`, la crea
`backup.sh`) coincida y que no sea mucho más pequeña que la anterior (un volcado que encoge a la
mitad es un volcado roto). Sale con código 1 y el motivo en el error:

```cron
30 6 * * * root VTP_BACKUP_DIR=/var/backups/vtp /usr/local/bin/vtp-backup-status
```

## Cuánto se puede perder y cuánto tarda recuperar

| Qué                                    | Valor actual                                                                   |
| -------------------------------------- | ------------------------------------------------------------------------------ |
| Pérdida máxima de datos (RPO)          | Hasta **24 horas** (una copia por noche)                                       |
| Tiempo para recuperar (RTO)            | Unas **2 horas** con el servidor sano; **medio día** si hay que armar otro VPS |
| Recuperación a un minuto exacto (PITR) | No: haría falta archivar el WAL; se evalúa cuando haya más volumen             |

Si en un día se venden muchos boletos y la pérdida de 24 horas es inaceptable, la mejora siguiente
es `pg_dump` cada 6 horas (cambia el cron a `15 */6 * * *`; las copias diarias siguen igual) antes
que montar WAL.

## Prueba de restauración (cada mes)

En tu computadora (con Docker y la llave privada), con la copia más reciente:

```sh
infrastructure/backup/restore-check.sh vtp-db-<fecha>.dump.age vtp-backup-key.txt \
  vtp-uploads-<fecha>.tar.age
```

Restaura en un contenedor temporal (nunca en producción), muestra cuántos usuarios,
organizaciones, reservas, pagos y migraciones tiene, cuenta los documentos KYC y borra todo al
terminar. Termina con `Restore check OK.`; anota la fecha de la prueba.

Cada prueba (y cada restauración real) se anota en el [registro de pruebas](restore-drills.md).

## Restaurar de verdad

Desde tu computadora (con la llave privada), sin copiar la llave al servidor:

```sh
VTP_COMPOSE='ssh deploy@vps docker compose -f /opt/vtp/compose.yml --env-file /etc/vtp/compose.env' \
  infrastructure/backup/restore.sh vtp-db-<fecha>.dump.age vtp-backup-key.txt \
  vtp-uploads-<fecha>.tar.age
```

`restore.sh` verifica la suma de control y que la llave abra la copia **antes** de tocar nada, pide
escribir `RESTORE`, guarda una copia de seguridad de lo que hay ahora (`~/vtp-before-restore-*.dump`),
detiene `api` y `web`, restaura (`--clean --if-exists`), comprueba que haya migraciones, devuelve los
documentos y vuelve a arrancar los servicios (también si algo falla a medias). Después revisa
`/api/v1/health/ready` y entra al portal.

Si el servidor mismo se perdió, el orden es: [preparar un VPS nuevo](vps-preparation.md), levantar el
stack vacío (las migraciones lo dejan al día), restaurar con el comando de arriba y apuntar el DNS.
Mientras tanto la app de pasajeros muestra el aviso de sin conexión y las ventas en efectivo
registradas por los conductores se sincronizan al volver.

A mano (si el script no sirve): detén la API, `age -d -i vtp-backup-key.txt -o db.dump <copia>`,
`pg_restore --clean --if-exists --no-owner` dentro del contenedor de Postgres, documentos con
`tar -C /app/var/uploads -xf -`, arranca y revisa `/health/ready`.

Si hay que restaurar por un incidente de seguridad, sigue también
[derechos e incidentes](../legal/derechos-e-incidentes.md).
