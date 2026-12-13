# Telegram (avisos y bot para pasajeros y transportistas)

Telegram es **gratis** y no tiene la ventana de 24 horas de WhatsApp: el bot puede escribirle en
cualquier momento a quien lo inició. Está **apagado** hasta que lo configures
(`TELEGRAM_DELIVERY=cloud`). Decisión: ADR-086.

## Qué hace

La persona **conecta su Telegram a su cuenta** desde la app (pasajeros: **Cuenta → Conectar
Telegram**; transportistas: pantalla principal → **Conectar Telegram**). Se abre Telegram con un
enlace de un solo uso (dura 15 minutos); al tocar **Iniciar**, el chat queda unido a la cuenta.

| Quién         | Qué recibe y qué puede hacer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pasajero      | Los mismos avisos que en la app (viaje tomado, reserva, reembolso…). Con **Pedir taxi o moto**: tipo → desde dónde → a dónde (con el precio) → dónde lo buscan (texto o ubicación 📍) → personas → **Pedir**. **Mi viaje** muestra el estado y permite cancelarlo; al terminar el viaje llegan las **estrellas** para calificarlo. **Mis boletos** lista los próximos y **Reservar puesto** (con cuenta) busca salidas de bus y aparta los asientos: origen → destino → día → salida → cuántos viajan → nombre y cédula (o pasaporte) de cada uno; el puesto queda apartado y **se paga en la app**. |
| Transportista | Avisos de la app y, cuando llega un **pedido nuevo**, un botón **✅ Aceptar** (el primero gana). Menú: **En línea / Fuera de línea**, **Pedidos abiertos**, **Mi viaje** con «Recogí al pasajero» y «Llegamos»; si el pasajero no llega, **El pasajero no llegó** (tras 10 minutos de espera) o **Devolver el viaje**, con las mismas reglas y costos de la app (ADR-083).                                                                                                                                                                                                                           |

El bot actúa **como la cuenta conectada**: respeta bloqueos, documentos vencidos, deuda y límites
igual que la app. Nunca muestra ni pide datos bancarios; los pagos y documentos siguen en las apps.
Los pedidos **de terminal** se aceptan también desde el chat: tras **Aceptar** el bot pregunta el precio; escríbelo (`3`, `2,5`, `$4` en dólares o `150 bs` en bolívares).

**Sin cuenta:** quien escribe `/start` al bot recibe un perfil de invitado y puede pedir taxi o moto. Su historial queda en ese perfil de invitado (no se une a una cuenta que conecte después) y para reservar buses necesita una cuenta.

**Desconectar Telegram** (en
el bot o en la app) borra el vínculo.

## Idioma

El bot y los avisos hablan en el idioma de Telegram de la persona al conectar (español, inglés o
portugués de Brasil; español si es otro). Los textos están en
`packages/shared-types/src/i18n/telegram-messages.ts`.

## Cómo activarlo

1. En Telegram habla con **@BotFather** → `/newbot` → elige nombre y usuario (termina en `bot`). Guarda
   el **token** y el **usuario** (sin la @).
2. En `apps/api/.env` (o el `.env` del servidor):

   ```
   TELEGRAM_DELIVERY=cloud
   TELEGRAM_BOT_TOKEN=123456:ABC...
   TELEGRAM_BOT_USERNAME=mi_vtp_bot
   TELEGRAM_WEBHOOK_SECRET=<texto aleatorio de 32 caracteres: letras, números, _ y ->
   PUBLIC_WEB_URL=https://TU-DOMINIO
   ```

   Un secreto cómodo: `openssl rand -hex 24`.

3. Reinicia la API y dile a Telegram dónde enviar los mensajes (una sola vez; la API debe ser
   alcanzable por HTTPS). Lo más fácil es el script, que lee el token y el secreto de `apps/api/.env`
   (no quedan en el historial de la terminal):

   ```bash
   pnpm telegram:webhook me                          # comprueba el token
   pnpm telegram:webhook set https://TU-DOMINIO      # pone el webhook
   pnpm telegram:webhook info                        # estado y último error
   pnpm telegram:webhook delete                      # lo quita
   ```

   O a mano:

   ```bash
   curl -sS "https://api.telegram.org/bot<TOKEN>/setWebhook" \
     --data-urlencode "url=https://TU-DOMINIO/api/v1/telegram/webhook" \
     --data-urlencode "secret_token=<TELEGRAM_WEBHOOK_SECRET>" \
     --data-urlencode 'allowed_updates=["message","callback_query"]'
   ```

4. Prueba: en la app toca **Conectar Telegram**, inicia el bot y escribe `/menu`.

En desarrollo usa `TELEGRAM_DELIVERY=console`: los mensajes salen en los logs de la API en vez de ir
a Telegram, y los tests (`telegram.e2e-spec.ts`) usan ese modo.

## Si algo falla

| Síntoma                               | Causa probable                                                                                |
| ------------------------------------- | --------------------------------------------------------------------------------------------- |
| La app no muestra "Conectar Telegram" | `TELEGRAM_DELIVERY` está en `disabled` (la API responde `enabled: false`)                     |
| El bot no responde                    | El webhook no está puesto o el secreto no coincide (`getWebhookInfo` muestra el último error) |
| «Ese enlace ya no sirve»              | Se usó o pasaron 15 minutos: genera otro en la app                                            |
| Dejó de recibir avisos                | Bloqueó el bot: el chat se olvida en el siguiente aviso; que lo conecte de nuevo              |
