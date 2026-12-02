# MauriceTV · mando

Mando web para el panel de MauriceTV. Se abre escaneando el QR del panel: no hay app que instalar ni cuentas, porque las órdenes viajan por un canal **PeerJS** (WebRTC) directo entre los dos navegadores.

## Cómo funciona

- El QR lleva solo la sala: `?s=<sala>`.
- El mando se conecta al id `salon-panel-<sala>` del cloud público de PeerJS y abre un canal de datos con el panel; se reconecta solo si el panel recarga o se pierde la conexión.
- Al enlazarse, el panel oculta el QR y muestra "En línea".
- Touchpad con envío agrupado a **30 Hz**, teclado d-pad, pestaña de apps y Play/Pausa que pausa y reanuda el reproductor del panel (YouTube, Twitch o Spotify), con el estado real que devuelve el panel.

## Desarrollo

```bash
bun install
bun run dev     # http://127.0.0.1:5175
bun run build
```

Sin parámetros de QR muestra la pantalla de espera. Una vez escaneado, guarda la sala en `localStorage` y funciona al volver a abrirlo.

## Despliegue en Vercel

1. Importa el repo en Vercel (framework: Vite).
2. Build `bun run build`, output `dist`.
3. En el panel, pon esta URL en **Ajustes → URL del mando** y vuelve a escanear el QR.

No necesita variables de entorno: la sala llega por el QR.
