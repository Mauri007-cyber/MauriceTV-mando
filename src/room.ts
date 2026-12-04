import Peer from 'peerjs'
import type { DataConnection } from 'peerjs'

export type Command =
  | { k: 'key'; v: string }
  | { k: 'ptr'; dx: number; dy: number }
  | { k: 'click' }
  | { k: 'app'; id: string }
  | { k: 'media'; v: 'play' | 'pause' }
  | { k: 'vol'; v: 'up' | 'down' | 'mute' }
  | { k: 'text'; v: string }
  | { k: 'erase' }
  | { k: 'home' }
  | { k: 'scroll'; dy: number }

// Campo con el foco en la tele: dice donde escribe el mando.
export type Focus = { label: string; kind: 'text' | 'password'; max: number }

export type Room = {
  send: (command: Command) => void
  state: (on: boolean) => void
  close: () => void
}

export type RoomHandlers = {
  onCommand?: (command: Command) => void
  onState?: (on: boolean) => void
  onFocus?: (focus: Focus | null) => void
  // La piel la manda el panel por el canal, no este movil.
  onSkin?: (on: boolean) => void
  // Color del mundo enfocado en la tele: el mando tiñe su núcleo con él.
  onTinte?: (app: string, color: string) => void
  onRemotes?: (count: number) => void
  onLive?: (live: boolean) => void
  onDebug?: (text: string) => void
}

// PeerJS public cloud: no account, no project, no keys. Data goes peer to peer.
const PANEL_PREFIX = 'salon-panel-'
const ROOM_KEY = 'salon.mando.room'
const WATCH_MS = 800
const TRY_MS = 1400
const PING_MS = 1200
const SILENCE_MS = 3500
const MAX_WAIT = 5000

// The public cloud server is named outright: leaving it to the default made
// some versions probe fallbacks before registering the name.
// With only STUN, a home router or 4G (CGNAT/symmetric NAT) never links and
// the phone sits in "Conectando". The relay that the PeerJS client ships with
// goes back in, plus two STUN.
const NETWORK = {
  host: '0.peerjs.com',
  port: 443,
  secure: true,
  path: '/',
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
      {
        urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'],
        username: 'peerjs',
        credential: 'peerjsp',
      },
    ],
  },
}

function panelId(room: string): string {
  return `${PANEL_PREFIX}${room}`
}

export function rememberRoom(room: string): void {
  localStorage.setItem(ROOM_KEY, room)
}

export function rememberedRoom(): string | null {
  const room = localStorage.getItem(ROOM_KEY)
  return room && /^[a-z0-9]{8,20}$/.test(room) ? room : null
}

export function startRoom(_role: 'panel' | 'mando', room: string, handlers: RoomHandlers): Room {
  let peer: Peer | null = null
  let conn: DataConnection | null = null
  let pending: DataConnection | null = null
  let pendingAt = 0
  let sweep: number | null = null
  let closed = false
  let attempt = 0
  let nextAt = 0
  let pingedAt = 0
  let heardAt = 0
  // A dead channel can stay "open" for the browser: a ping only counts when
  // the panel answers, so an unanswered ping means the TV is gone.
  let pongAt = 0
  let awaiting = false
  // Timings only for the footer diagnostic.
  const startedAt = performance.now()
  const stamp = () => `${Math.round(performance.now() - startedAt)} ms`

  const drop = (target: DataConnection) => {
    if (pending === target) pending = null
    if (conn === target) {
      conn = null
      handlers.onLive?.(false)
    }
  }

  const dial = () => {
    if (closed || pending || !peer || peer.destroyed || !peer.open) return
    let next: DataConnection
    try {
      next = peer.connect(panelId(room), { reliable: true })
    } catch {
      return
    }
    pending = next
    pendingAt = Date.now()
    const lost = () => drop(next)
    next.on('open', () => {
      if (closed) {
        next.close()
        return
      }
      pending = null
      conn = next
      attempt = 0
      nextAt = 0
      pingedAt = 0
      heardAt = Date.now()
      pongAt = Date.now()
      awaiting = false
      handlers.onDebug?.(`P2P: enlazado con la tele · ${stamp()}`)
      handlers.onLive?.(true)
    })
    next.on('data', (raw) => {
      heardAt = Date.now()
      awaiting = false
      const message = raw as {
        t?: string
        on?: boolean
        f?: Focus | null
        app?: string
        color?: string
      }
      if (message.t === 'state' && typeof message.on === 'boolean') handlers.onState?.(message.on)
      if (message.t === 'skin' && typeof message.on === 'boolean') handlers.onSkin?.(message.on)
      if (message.t === 'focus') handlers.onFocus?.(message.f ?? null)
      // Un panel viejo no manda tinte y el mando se queda con el cian de casa.
      if (message.t === 'tinte' && typeof message.color === 'string') {
        handlers.onTinte?.(String(message.app ?? ''), message.color)
      }
    })
    next.on('close', lost)
    next.on('error', lost)
  }

  // A failed dial can stay silent (no event arrives again) and an open channel can
  // die without saying so, so the loop checks the channel, keeps it alive with
  // pings and spaces the retries while the TV is off.
  const beat = () => {
    if (closed) return
    if (!peer || peer.destroyed) {
      spawn()
      return
    }
    // A reconnect would reuse the old token; a fresh peer gets a new one.
    if (!peer.open) {
      if (peer.disconnected) {
        const dead = peer
        peer = null
        dead.destroy()
        spawn()
      }
      return
    }
    const now = Date.now()
    if (conn && conn.open) {
      if (awaiting && now - pongAt > 2200) {
        // The panel did not answer: the channel is dead even if it looks open.
        const dead = conn
        drop(dead)
        try {
          dead.close()
        } catch {
          /* ya cerrada */
        }
        awaiting = false
        nextAt = now
        attempt = 0
        return
      }
      if (now - heardAt > SILENCE_MS) {
        const dead = conn
        drop(dead)
        try {
          dead.close()
        } catch {
          /* ya cerrada */
        }
        // Dial again right away: the TV may be back already.
        nextAt = now
        attempt = 0
        return
      }
      if (now - pingedAt > PING_MS) {
        pingedAt = now
        pongAt = now
        awaiting = true
        try {
          conn.send({ t: 'ping' })
        } catch {
          // A dead channel can accept a send and never answer: drop it now.
          drop(conn)
          nextAt = now
        }
      }
      return
    }
    if (conn) drop(conn)
    if (pending && now - pendingAt > TRY_MS) {
      const stale = pending
      pending = null
      try {
        stale.close()
      } catch {
        /* ya cerrada */
      }
    }
    if (pending || now < nextAt) return
    dial()
    // First tries close together so the link arrives fast; then it spaces out
    // while the TV is off.
    const wait = attempt < 4 ? 450 * (attempt + 1) : Math.min(MAX_WAIT, 600 * 2 ** Math.min(attempt, 4))
    attempt += 1
    nextAt = now + wait
  }

  const spawn = () => {
    if (closed || (peer && !peer.destroyed)) return
    const next = new Peer({ debug: 0, ...NETWORK })
    peer = next
    next.on('open', () => {
      handlers.onLive?.(false)
      handlers.onDebug?.(`P2P: servidor listo · ${stamp()}, conectando a la tele`)
      dial()
    })
    next.on('disconnected', () => {
      handlers.onDebug?.('P2P: servidor caído, reintentando')
      if (peer !== next) return
      peer = null
      next.destroy()
    })
    // Without a listener, PeerJS propagates network errors: the beat retries.
    next.on('error', () => {})
  }

  // The phone sleeps with the screen off: on wake, forget the backoff and dial
  // right away instead of waiting for the next spaced retry.
  const wake = () => {
    if (closed || document.visibilityState !== 'visible') return
    attempt = 0
    nextAt = 0
    heardAt = Date.now()
    if (conn && conn.open) {
      // Still linked: just say hello so the panel knows the phone is back.
      pingedAt = 0
      beat()
      return
    }
    // A socket that slept with the phone can look alive but be dead: start
    // over with a fresh peer so the link does not wait for a timeout.
    const old = peer
    peer = null
    pending = null
    conn = null
    if (old) {
      try {
        old.destroy()
      } catch {
        /* ya cerrado */
      }
    }
    spawn()
  }
  document.addEventListener('visibilitychange', wake)

  spawn()
  sweep = window.setInterval(beat, WATCH_MS)

  return {
    send: (command) => {
      if (conn && conn.open) conn.send({ t: 'cmd', c: command })
    },
    state: () => {
      // The panel owns the state; the remote only shows it.
    },
    close: () => {
      closed = true
      document.removeEventListener('visibilitychange', wake)
      if (sweep !== null) window.clearInterval(sweep)
      handlers.onLive?.(false)
      try {
        pending?.close()
      } catch {
        /* ya cerrada */
      }
      pending = null
      conn?.close()
      conn = null
      peer?.destroy()
      peer = null
    },
  }
}
