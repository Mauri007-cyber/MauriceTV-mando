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
}

// PeerJS public cloud: no account, no project, no keys. Data goes peer to peer.
const PANEL_PREFIX = 'salon-panel-'
const ROOM_KEY = 'salon.mando.room'
const WATCH_MS = 2000
const TRY_MS = 4000

const NETWORK = {
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:global.stun.twilio.com:3478' },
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
    next.on('open', () => {
      if (closed) {
        next.close()
        return
      }
      pending = null
      conn = next
      handlers.onLive?.(true)
    })
    next.on('data', (raw) => {
      const message = raw as { t?: string; on?: boolean }
      if (message.t === 'state' && typeof message.on === 'boolean') handlers.onState?.(message.on)
    })
    next.on('close', () => drop(next))
    next.on('error', () => drop(next))
  }

  // A failed dial can go silent: no event arrives again, so a dead "Conectando"
  // never recovered. This loop keeps trying while there is no open channel.
  const beat = () => {
    if (closed || !peer || peer.destroyed) return
    if (!peer.open) {
      if (peer.disconnected) peer.reconnect()
      return
    }
    if (conn && conn.open) return
    if (conn) drop(conn)
    if (pending && Date.now() - pendingAt > TRY_MS) {
      const stale = pending
      pending = null
      try {
        stale.close()
      } catch {
        /* ya cerrada */
      }
    }
    dial()
  }

  peer = new Peer({ debug: 0, ...NETWORK })
  peer.on('open', () => {
    handlers.onLive?.(false)
    dial()
  })
  peer.on('disconnected', () => peer?.reconnect())
  // Sin listener, PeerJS propaga los errores de red: el vigilante reintenta.
  peer.on('error', () => {})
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
