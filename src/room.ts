import Peer from 'peerjs'
import type { DataConnection } from 'peerjs'

export type Command =
  | { k: 'key'; v: string }
  | { k: 'ptr'; dx: number; dy: number }
  | { k: 'click' }
  | { k: 'app'; id: string }
  | { k: 'media'; v: 'play' | 'pause' }

export type Room = {
  send: (command: Command) => void
  state: (on: boolean) => void
  close: () => void
}

export type RoomHandlers = {
  onCommand?: (command: Command) => void
  onState?: (on: boolean) => void
  onRemotes?: (count: number) => void
  onLive?: (live: boolean) => void
  onDebug?: (text: string) => void
}

// PeerJS public cloud: no account, no project, no keys. Data goes peer to peer.
const PANEL_PREFIX = 'salon-panel-'
const ROOM_KEY = 'salon.mando.room'
const WATCH_MS = 1000
const TRY_MS = 4000
const PING_MS = 3000
const SILENCE_MS = 9000
const MAX_WAIT = 8000

// STUN plus a public TURN fallback: a phone on mobile data behind a strict NAT
// can still reach the TV.
const NETWORK = {
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:global.stun.twilio.com:3478' },
      {
        urls: [
          'turn:openrelay.metered.ca:80',
          'turn:openrelay.metered.ca:443',
          'turn:openrelay.metered.ca:443?transport=tcp',
        ],
        username: 'openrelayproject',
        credential: 'openrelayproject',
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
      handlers.onDebug?.('P2P: enlazado con la tele')
      handlers.onLive?.(true)
    })
    next.on('data', (raw) => {
      heardAt = Date.now()
      const message = raw as { t?: string; on?: boolean }
      if (message.t === 'state' && typeof message.on === 'boolean') handlers.onState?.(message.on)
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
      if (now - heardAt > SILENCE_MS) {
        const dead = conn
        drop(dead)
        try {
          dead.close()
        } catch {
          /* ya cerrada */
        }
        nextAt = now + 500
        attempt = 0
        return
      }
      if (now - pingedAt > PING_MS) {
        pingedAt = now
        conn.send({ t: 'ping' })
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
    const wait = Math.min(MAX_WAIT, 1000 * 2 ** Math.min(attempt, 5))
    attempt += 1
    nextAt = now + wait
  }

  const spawn = () => {
    if (closed || (peer && !peer.destroyed)) return
    const next = new Peer({ debug: 0, ...NETWORK })
    peer = next
    next.on('open', () => {
      handlers.onLive?.(false)
      handlers.onDebug?.('P2P: servidor listo, conectando a la tele')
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
