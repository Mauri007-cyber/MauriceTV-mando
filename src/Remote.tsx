import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { APPS } from './apps'
import { rememberRoom, rememberedRoom, startRoom } from './room'
import type { Command, Room } from './room'

type Mode = 'touch' | 'keys' | 'apps'
type Key = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight' | 'Enter' | 'Backspace' | ' '
type Config = { s: string }

function readConfig(): Config | null {
  const params = new URLSearchParams(window.location.search)
  const s = params.get('s')
  if (s && /^[a-z0-9]{8,20}$/.test(s)) {
    rememberRoom(s)
    window.history.replaceState({}, '', window.location.pathname)
    return { s }
  }
  const room = rememberedRoom()
  return room ? { s: room } : null
}

export default function Remote() {
  const [config] = useState<Config | null>(readConfig)
  const [mode, setMode] = useState<Mode>('touch')
  const [online, setOnline] = useState(false)
  const [touched, setTouched] = useState(false)
  const [last, setLast] = useState('')
  const [playing, setPlaying] = useState<boolean | null>(null)
  const [diag, setDiag] = useState('P2P: arrancando')
  const [draft, setDraft] = useState('')

  const roomRef = useRef<Room | null>(null)
  const buffer = useRef({ dx: 0, dy: 0 })
  const timer = useRef<number | null>(null)
  const moved = useRef(0)
  const pointer = useRef({ x: 0, y: 0 })
  const active = useRef(false)

  useEffect(() => {
    if (!config) return
    const session = startRoom('mando', config.s, {
      onLive: setOnline,
      onState: setPlaying,
      onDebug: setDiag,
    })
    roomRef.current = session
    return () => {
      roomRef.current = null
      session.close()
    }
  }, [config])

  const send = useCallback((command: Command) => {
    roomRef.current?.send(command)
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
    }, 16)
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
    // iPhone delivers several points per frame; using them all is what makes the
    // cursor travel smoothly instead of jumping.
    const native = event.nativeEvent
    // The coalesced list can come back empty (some browsers, synthetic events),
    // and then the cursor would not move at all: fall back to the event itself.
    const merged = native.getCoalescedEvents?.() ?? []
    const points = merged.length > 0 ? merged : [native]
    for (const point of points) {
      const dx = point.clientX - pointer.current.x
      const dy = point.clientY - pointer.current.y
      if (!dx && !dy) continue
      pointer.current = { x: point.clientX, y: point.clientY }
      moved.current += Math.abs(dx) + Math.abs(dy)
      buffer.current.dx += dx * 1.7
      buffer.current.dy += dy * 1.7
    }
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
        <p className="brand">MauriceTV · mando</p>
        <h1>Escanea el QR</h1>
        <p className="copy">
          Abre el código que sale en el panel. Solo trae la sala: este mando no necesita instalar
          nada, ni cuenta, ni estar en la misma wifi.
        </p>
      </main>
    )
  }

  return (
    <main className="remote">
      <header className="head">
        <p className="brand">MauriceTV · mando</p>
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

      {/* El teclado del móvil: escribe en el campo que tenga el foco en la tele. */}
      <form
        className="typebar"
        onSubmit={(event) => {
          event.preventDefault()
          const value = draft.trim()
          if (!value) return
          buzz()
          setLast(`texto: ${value}`)
          send({ k: 'text', v: value })
          setDraft('')
        }}
      >
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Buscar en Netflix…"
          aria-label="Texto para la tele"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="send"
        />
        <button
          type="button"
          className="type-key"
          aria-label="Borrar una letra"
          onClick={() => {
            buzz()
            setLast('borrar')
            send({ k: 'erase' })
          }}
        >
          ⌫
        </button>
        <button type="submit" className="type-send">
          Enviar
        </button>
      </form>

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
        <span className="host">
          sala {config.s} · build {__COMMIT__}
        </span>
        <span>{diag}</span>
      </footer>
    </main>
  )
}
