# Salón · mando

Mando web para el panel del salón. Se abre escaneando el QR del panel: no hay app que instalar ni hace falta estar en la misma wifi, porque las órdenes viajan por **Supabase Realtime**.

## Cómo funciona

- El QR lleva la configuración en la URL: `?s=<sala>&u=<supabase-url>&k=<anon-key>`.
- El mando se une al canal `salon-<sala>`, se registra en presencia (para que el panel oculte el QR) y emite `cmd` con puntero, teclas, clic o app.
- Touchpad con envío agrupado a **30 Hz**, teclado d-pad y pestaña de apps.

## Desarrollo

```bash
bun install
bun run dev     # http://127.0.0.1:5175
bun run build
```

Sin parámetros de QR muestra la pantalla de espera. Una vez escaneado, guarda la configuración en `localStorage` y funciona al volver a abrirlo.

## Despliegue en Vercel

1. Importa el repo en Vercel (framework: Vite).
2. Build `bun run build`, output `dist`.
3. En el panel, pon esta URL en **Ajustes → URL del mando** y vuelve a escanear el QR.

No necesita variables de entorno: la configuración llega por el QR.
