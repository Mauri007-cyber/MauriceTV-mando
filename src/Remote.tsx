import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { createClient } from '@supabase/supabase-js'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { APPS } from './apps'

type Mode = 'touch' | 'keys' | 'apps'
type Key = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight' | 'Enter' | 'Backspace' | ' '
type Config = { s: string; u: string; k: string }

const STORE = 'salon.mando'

function readConfig(): Config | null {
  const params = new URLSearchParams(window.location.search)
  const s = params.get('s')
  const u = params.get('u')
  const k = params.get('k')
  if (s && u && k) {
    const config = { s, u, k }
    localStorage.setItem(STORE, JSON.stringify(config))
    window.history.replaceState({}, '', window.location.pathname)
    return config
  }
  try {
    const raw = localStorage.getItem(STORE)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<Config>
    if (typeof parsed.s !== 'string' || typeof parsed.u !== 'string' || typeof parsed.k !== 'string') {
      return null
    }
    return { s: parsed.s, u: parsed.u, k: parsed.k }
  } catch {
    return null
  }
}

export default function Remote() {
  const [config] = useState<Config | null>(readConfig)
  const [mode, setMode] = useState<Mode>('touch')
  const [online, setOnline] = useState(false)
  const [touched, setTouched] = useState(false)
  const [last, setLast] = useState('')
  const [playing, setPlaying] = useState<boolean | null>(null)

  const channelRef = useRef<RealtimeChannel | null>(null)
  const buffer = useRef({ dx: 0, dy: 0 })
  const timer = useRef<number | null>(null)
  const moved = useRef(0)
  const pointer = useRef({ x: 0, y: 0 })
  const active = useRef(false)

  useEffect(() => {
    if (!config) return
    const client = createClient(config.u, config.k, {
      realtime: { params: { eventsPerSecond: 40 } },
      auth: { persistSession: false },
    })
    const channel = client.channel(`salon-${config.s}`, {
      config: { presence: { key: `mando-${Math.random().toString(36).slice(2, 8)}` } },
    })
    channelRef.current = channel
    channel.on('broadcast', { event: 'play' }, ({ payload }) => {
      const on = (payload as { on?: boolean } | null)?.on
      if (typeof on === 'boolean') setPlaying(on)
    })
    channel.subscribe((status) => {
      setOnline(status === 'SUBSCRIBED')
      if (status === 'SUBSCRIBED') void channel.track({ role: 'remote', at: Date.now() })
    })
    return () => {
      void client.removeChannel(channel)
      channelRef.current = null
    }
  }, [config])

  const send = useCallback((payload: Record<string, unknown>) => {
    const channel = channelRef.current
    if (!channel) return
    void channel.send({ type: 'broadcast', event: 'cmd', payload })
  }, [])

  const flush = useCallback(() => {
    const { dx, dy } = buffer.current
    if (!dx && !dy) return
    buffer.current = { dx: 0, dy: 0 }
    send({ k: 'ptr', dx, dy })
  }, [send])

  const schedule = useCallback(() => {
    if (timer.current !== null) return
    timer.current = window.setTimeout(() => {
      timer.current = null
      flush()
    }, 33)
  }, [flush])

  useEffect(() => {
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
    }
  }, [])

  const buzz = (ms = 10) => {
    if ('vibrate' in navigator) navigator.vibrate?.(ms)
  }

  const press = (key: Key, label: string) => {
    setLast(label)
    buzz()
    send({ k: 'key', v: key })
  }

  const media = (value: 'play' | 'pause') => {
    setLast(value)
    setPlaying(value === 'play')
    buzz()
    send({ k: 'media', v: value })
  }

  const onDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      /* captura opcional */
    }
    active.current = true
    moved.current = 0
    pointer.current = { x: event.clientX, y: event.clientY }
    setTouched(true)
  }

  const onMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!active.current) return
    const dx = event.clientX - pointer.current.x
    const dy = event.clientY - pointer.current.y
    pointer.current = { x: event.clientX, y: event.clientY }
    moved.current += Math.abs(dx) + Math.abs(dy)
    buffer.current.dx += dx * 1.7
    buffer.current.dy += dy * 1.7
    schedule()
  }

  const onUp = () => {
    if (!active.current) return
    active.current = false
    if (moved.current < 12) {
      buzz(14)
      setLast('clic')
      send({ k: 'click' })
    }
    if (timer.current !== null) {
      window.clearTimeout(timer.current)
      timer.current = null
    }
    flush()
  }

  if (!config) {
    return (
      <main className="remote remote--empty">
        <p className="brand">Salón · mando</p>
        <h1>Escanea el QR</h1>
        <p className="copy">
          Abre el código que sale en el panel. Trae la sala y la configuración: este mando no necesita
          instalar nada ni estar en la misma wifi.
        </p>
      </main>
    )
  }

  return (
    <main className="remote">
      <header className="head">
        <p className="brand">Salón · mando</p>
        <div className={`status${online ? ' is-on' : ''}`}>
          <span className="dot" />
          {online ? 'Enlazado' : 'Conectando'}
        </div>
      </header>

      <div className="tabs" role="tablist" aria-label="Modo del mando">
        {(
          [
            ['touch', 'Touchpad'],
            ['keys', 'Teclas'],
            ['apps', 'Apps'],
          ] as [Mode, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={mode === id}
            className={`tab${mode === id ? ' is-on' : ''}`}
            onClick={() => setMode(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === 'touch' && (
        <div
          className={`pad${touched ? ' is-touched' : ''}`}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          role="application"
          aria-label="Touchpad: arrastra para mover el cursor y toca para hacer clic"
        >
          <span className="pad-grid" aria-hidden="true" />
          <span className="reticle" aria-hidden="true" />
          <span className="pad-hint">Arrastra · toca para clic</span>
        </div>
      )}

      {mode === 'keys' && (
        <div className="dpad">
          <button type="button" className="key up" onClick={() => press('ArrowUp', 'arriba')} aria-label="Arriba">
            ↑
          </button>
          <button type="button" className="key left" onClick={() => press('ArrowLeft', 'izquierda')} aria-label="Izquierda">
            ←
          </button>
          <button type="button" className="key ok" onClick={() => press('Enter', 'ok')} aria-label="Aceptar">
            OK
          </button>
          <button type="button" className="key right" onClick={() => press('ArrowRight', 'derecha')} aria-label="Derecha">
            →
          </button>
          <button type="button" className="key down" onClick={() => press('ArrowDown', 'abajo')} aria-label="Abajo">
            ↓
          </button>
        </div>
      )}

      {mode === 'apps' && (
        <div className="apps">
          {APPS.map((app) => (
            <button
              key={app.id}
              type="button"
              className="app"
              onClick={() => {
                buzz()
                setLast(`abrir ${app.name}`)
                send({ k: 'app', id: app.id })
              }}
            >
              <img src={app.logo} alt="" width={20} height={20} />
              <span>{app.name}</span>
            </button>
          ))}
        </div>
      )}

      <div className="media">
        <button type="button" onClick={() => media('play')}>
          Play
        </button>
        <button type="button" onClick={() => media('pause')}>
          Pausa
        </button>
        <span className={`media-state${playing ? ' is-on' : ''}`}>
          {playing === null ? 'Sin datos' : playing ? 'Suena' : 'En pausa'}
        </span>
      </div>

      <div className="actions">
        <button type="button" className="action" onClick={() => press('Backspace', 'atrás')}>
          Atrás
        </button>
        <button type="button" className="action action--ok" onClick={() => press('Enter', 'ok')}>
          Elegir
        </button>
      </div>

      <footer className="foot">
        <span>{last ? `Enviado: ${last}` : 'Arrastra para mover el puntero'}</span>
        <span className="host">sala {config.s}</span>
      </footer>
    </main>
  )
}
