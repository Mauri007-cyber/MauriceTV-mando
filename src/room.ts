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
const RETRY_MS = 1500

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
  let retry: number | null = null
  let closed = false

  const later = (ms: number, task: () => void) => {
    if (closed || retry !== null) return
    retry = window.setTimeout(() => {
      retry = null
      if (!closed) task()
    }, ms)
  }

  const dial = () => {
    if (closed || !peer || peer.destroyed) return
    const next = peer.connect(panelId(room), { reliable: true })
    next.on('open', () => {
      conn = next
      handlers.onLive?.(true)
    })
    next.on('data', (raw) => {
      const message = raw as { t?: string; on?: boolean }
      if (message.t === 'state' && typeof message.on === 'boolean') handlers.onState?.(message.on)
    })
    const lost = () => {
      if (conn === next) {
        conn = null
        handlers.onLive?.(false)
      }
      later(RETRY_MS, dial)
    }
    next.on('close', lost)
    next.on('error', lost)
  }

  const open = () => {
    if (closed) return
    peer = new Peer({ debug: 0, ...NETWORK })
    peer.on('open', () => {
      handlers.onLive?.(false)
      dial()
    })
    peer.on('disconnected', () => peer?.reconnect())
    // Panel not open yet (or the id is still settling): keep trying.
    peer.on('error', () => later(RETRY_MS + 500, dial))
  }

  open()

  return {
    send: (command) => {
      if (conn && conn.open) conn.send({ t: 'cmd', c: command })
    },
    state: () => {
      // The panel owns the state; the remote only shows it.
    },
    close: () => {
      closed = true
      if (retry !== null) window.clearTimeout(retry)
      handlers.onLive?.(false)
      conn?.close()
      conn = null
      peer?.destroy()
      peer = null
    },
  }
}
