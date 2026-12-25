# Prueba de carga y ensayo de recuperación

Dos cosas que hay que hacer **una vez antes de abrir al público** y repetir después de cambios
grandes: saber cuánta gente aguanta el servidor en la hora pico, y comprobar que sabes recuperarlo.
Hasta hacerlas no hay cifras de capacidad ([lo que falta medir](resilience.md)).

## 1. Prueba de carga (hora pico)

`infrastructure/scripts/load-test.mjs` simula, a la vez, dos tipos de personas contra una **copia**
de la API (usa solo Node, no hay nada que instalar):

- **Curiosos** (`--browsers`): buscan salidas y abren el mapa de puestos. Es lo más frecuente.
- **Compradores** (`--buyers`): abren una cuenta de invitado y **aparten puestos**. Escribe en la
  base: crea invitados y reservas que vencen solas.

> **Nunca contra producción.** El script se niega a correr si la dirección no es tu máquina o una
> red privada (`localhost`, `127.*`, `10.*`, `192.168.*`, `172.16–31.*`). `--allow-remote` lo
> permite, pero solo úsalo en un servidor de pruebas.

### Preparar

1. Una base con datos: `pnpm seed:demo` (crea empresas, rutas y salidas diarias).
2. La API con los límites subidos; si no, mides el límite de peticiones y no el servidor (verás
   muchos `429`):

   ```bash
   RATE_LIMIT_MAX=100000 AUTH_RATE_LIMIT_MAX=100000 GUEST_MAX_PER_IP_HOUR=1000 pnpm dev:api
   ```

   Para medir de verdad conviene la imagen de producción en un VPS de prueba, con el mismo
   tamaño que el real; en tu computadora los números solo sirven para comparar antes y después.

### Correr

```bash
node infrastructure/scripts/load-test.mjs --browsers 40 --buyers 10 --seconds 60
```

| Opción            | Por defecto | Qué es                                                                    |
| ----------------- | ----------- | ------------------------------------------------------------------------- |
| `--api`           | `localhost` | Dirección de la API (`VTP_API_URL` también sirve)                         |
| `--browsers`      | 40          | Personas mirando salidas a la vez                                         |
| `--buyers`        | 10          | Personas apartando puestos a la vez                                       |
| `--guests`        | 20          | Cuentas de invitado que se abren (máximo `GUEST_MAX_PER_IP_HOUR`)         |
| `--seconds`       | 60          | Duración                                                                  |
| `--browse-p95-ms` | 800         | Límite de latencia (p95) de las lecturas para dar el resultado como bueno |

Escalones sugeridos: `--browsers 20 --buyers 5`, luego `60/15`, luego `150/30`. Anota el primero que
falla: esa es la capacidad con ese servidor.

### Leer el resultado

Cada fila es un tipo de petición. Columnas: `ok`, `conflict` (otro se llevó el puesto primero:
normal), `throttled` (límite de peticiones, `429`), `unexpected` (otro 4xx: algo está mal en la
petición o una regla la rechazó), `5xx` (la API falló) y `noanswer` (no contestó). Las latencias
(`p50`, `p95`, `p99`, en milisegundos) cuentan solo las que salieron bien.

El resultado es **✔ OK** si no hubo errores 5xx, ni peticiones sin respuesta, ni rechazos
inesperados, las lecturas tienen p95 por debajo del límite y `/health/ready` sigue en 200. Si no,
sale con código 1 y dice por qué.

### Mientras corre (en otra terminal del servidor)

- **Conexiones a la base** (el grupo es de `DATABASE_POOL_MAX`, 10 por defecto; la base admite 60):

  ```bash
  docker compose -f /opt/vtp/compose.yml --env-file /etc/vtp/compose.env exec postgres sh -c \
    'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "select state, count(*) from pg_stat_activity where datname = current_database() group by 1"'
  ```

  Casi todas en `active` y la API lenta con el procesador libre: el grupo se saturó; sube
  `DATABASE_POOL_MAX` sin acercarte a las 60 conexiones que admite la base (deja margen para los
  respaldos y las migraciones) y repite.

- **Procesador y memoria**: `docker stats` (API, web y base). Si el procesador está al 100 % antes
  que el grupo de conexiones, el servidor es el límite: un VPS más grande, no más conexiones.

### Decidir

| Lo que ves                                             | Qué hacer                                                                      |
| ------------------------------------------------------ | ------------------------------------------------------------------------------ |
| p95 de lecturas sube pero sin errores                  | Está al límite: anota las cifras y deja margen (opera al 50–60 % de ese nivel) |
| Muchos `5xx` o `noanswer`                              | Bajó de capacidad: revisa los registros de la API y el grupo de conexiones     |
| Muchos `unexpected`                                    | Mira el ejemplo que imprime: suele ser una regla (tope por persona, datos)     |
| Todo bien con carga mayor a la que esperas el día pico | Registra la fecha y las cifras abajo                                           |

### Registro de pruebas de carga

| Fecha | Servidor (CPU/RAM) | Curiosos/Compradores | p95 lecturas | 5xx | Notas |
| ----- | ------------------ | -------------------- | ------------ | --- | ----- |
|       |                    |                      |              |     |       |

## 2. Ensayo de recuperación (antes de abrir)

No hay un procedimiento nuevo: son los que ya existen, en este orden, con el cronómetro en la mano.
Anota cuánto tardó cada paso: el total es tu tiempo real de recuperación (hoy se estima en 2 horas).

1. **Copia real**: `backup.sh` y `backup-status.sh` ([copias](backups.md)).
2. **Verificar**: `restore-check.sh` con esa copia; anótalo en el
   [registro de pruebas de restauración](restore-drills.md).
3. **Restaurar de verdad** en un VPS de prueba con `restore.sh` y entrar al portal con los datos
   restaurados ([restaurar](backups.md#restaurar-de-verdad)).
4. **Fallos a propósito** en el servidor real (30 minutos; los pasos están en
   [resistencia](resilience.md#lo-que-falta-medir)): matar la API, parar la base, una imagen que no
   arranca y `rollback.sh previous`.
5. **Aviso externo**: comprueba que el monitor te avisa cuando paras la API en el paso 4.

Si un paso no sale como dice la guía, corrige la guía en el mismo momento: ese es el valor del
ensayo.
