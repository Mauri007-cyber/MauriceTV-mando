import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { APPS } from './apps'
import { rememberRoom, rememberedRoom, startRoom } from './room'
import type { Command, Room } from './room'

type Mode = 'touch' | 'keys' | 'apps'
type Key = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight' | 'Enter' | 'Backspace' | ' '
type Config = { s: string }

const SENS_KEY = 'mando.sens'
// Puntero de la tele a fondo de joystick: unos 1100 px por segundo.
const SPEED = 1100
// Giroscopio: grados de giro a píxeles, por cada punto de sensibilidad.
const TILT = 16

function readSens(): number {
  const raw = Number(localStorage.getItem(SENS_KEY))
  return Number.isFinite(raw) && raw >= 0.4 && raw <= 2.4 ? raw : 1
}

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
  const [sens, setSens] = useState(readSens)
  const [gyroOn, setGyroOn] = useState(false)
  const [gyroMsg, setGyroMsg] = useState<string | null>(null)
  // Las mismas letras del arranque de la tele, al abrir el mando.
  const [intro, setIntro] = useState(true)

  const roomRef = useRef<Room | null>(null)
  const knobRef = useRef<HTMLSpanElement | null>(null)
  const origin = useRef({ x: 0, y: 0 })
  const travel = useRef({ x: 0, y: 0 })
  const radius = useRef(120)
  const moved = useRef(0)
  const active = useRef(false)
  const sensRef = useRef(sens)
  const scrollTimer = useRef<number | null>(null)
  const gyro = useRef<{ on: boolean; last: { beta: number; gamma: number } | null }>({
    on: false,
    last: null,
  })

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

  useEffect(() => {
    const timer = window.setTimeout(() => setIntro(false), 3000)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    sensRef.current = sens
  }, [sens])

  const send = useCallback((command: Command) => {
    roomRef.current?.send(command)
  }, [])

  // El punto sigue al dedo como un joystick: se aparta del centro al deslizar
  // y vuelve solo al soltar. El puntero de la tele corre con lo apartado que
  // esté el punto, así que mantener el dedo a un lado sigue avanzando.
  const paint = useCallback(() => {
    const knob = knobRef.current
    if (!knob) return
    knob.style.transform = `translate3d(${travel.current.x}px, ${travel.current.y}px, 0)`
  }, [])

  useEffect(() => {
    if (!touched) return
    let raf = 0
    let prev = performance.now()
    const loop = (now: number) => {
      const dt = Math.min(64, Math.max(0, now - prev))
      prev = now
      const nx = travel.current.x / radius.current
      const ny = travel.current.y / radius.current
      if (Math.abs(nx) > 0.05 || Math.abs(ny) > 0.05) {
        const step = (SPEED * sens * dt) / 1000
        send({ k: 'ptr', dx: nx * step, dy: ny * step })
      }
      raf = window.requestAnimationFrame(loop)
    }
    raf = window.requestAnimationFrame(loop)
    return () => window.cancelAnimationFrame(raf)
  }, [touched, sens, send])

  const changeSens = (value: number) => {
    setSens(value)
    localStorage.setItem(SENS_KEY, String(value))
  }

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

  // Scroll: un toque baja un poco y, si se mantiene, sigue bajando.
  const startScroll = (dy: number) => {
    buzz(6)
    send({ k: 'scroll', dy })
    if (scrollTimer.current !== null) window.clearInterval(scrollTimer.current)
    scrollTimer.current = window.setInterval(() => send({ k: 'scroll', dy }), 140)
  }

  const stopScroll = () => {
    if (scrollTimer.current === null) return
    window.clearInterval(scrollTimer.current)
    scrollTimer.current = null
  }

  // Giroscopio: con el botón pulsado, girar el móvil mueve el puntero. El
  // primer evento solo marca la referencia, así que no salta al empezar.
  const tilt = useCallback(
    (event: DeviceOrientationEvent) => {
      if (!gyro.current.on) return
      const { beta, gamma } = event
      if (beta === null || gamma === null) return
      const previous = gyro.current.last
      gyro.current.last = { beta, gamma }
      if (!previous) return
      const gain = TILT * sensRef.current
      const dx = (gamma - previous.gamma) * gain
      const dy = (beta - previous.beta) * gain
      if (Math.abs(dx) < 0.4 && Math.abs(dy) < 0.4) return
      send({ k: 'ptr', dx, dy })
    },
    [send],
  )

  const stopGyro = useCallback(() => {
    gyro.current = { on: false, last: null }
    setGyroOn(false)
    window.removeEventListener('deviceorientation', tilt)
  }, [tilt])

  const startGyro = async () => {
    const sensors = (
      window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }
    ).DeviceOrientationEvent
    if (!sensors) {
      setGyroMsg('Este navegador no tiene sensores de movimiento')
      return
    }
    // iOS pide permiso dentro de un toque: este botón lo es.
    if (typeof sensors.requestPermission === 'function') {
      try {
        const state = await sensors.requestPermission()
        if (state !== 'granted') {
          setGyroMsg('Sin permiso de movimiento: actívalo para este sitio')
          return
        }
      } catch {
        setGyroMsg('El navegador no deja pedir el movimiento')
        return
      }
    }
    gyro.current = { on: true, last: null }
    setGyroOn(true)
    setGyroMsg(null)
    window.addEventListener('deviceorientation', tilt)
  }

  useEffect(() => {
    return () => {
      window.removeEventListener('deviceorientation', tilt)
      if (scrollTimer.current !== null) window.clearInterval(scrollTimer.current)
    }
  }, [tilt])

  // El teclado manda lo que se escribe letra a letra, sin enviar el campo
  // entero: así los PIN de Disney+ o Netflix pasan de casilla solos y el
  // teclado del móvil no se cierra en cada dígito.
  const typeIn = (value: string) => {
    const previous = draft
    if (value === previous) return
    if (value.length > previous.length && value.startsWith(previous)) {
      send({ k: 'text', v: value.slice(previous.length) })
    } else if (value.length < previous.length && previous.startsWith(value)) {
      for (let index = 0; index < previous.length - value.length; index += 1) send({ k: 'erase' })
    } else {
      // Autocorrección o pegado: se rehace el campo entero.
      for (let index = 0; index < previous.length; index += 1) send({ k: 'erase' })
      if (value) send({ k: 'text', v: value })
    }
    setDraft(value)
    setLast(`texto: ${value}`)
  }

  const onDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      /* captura opcional */
    }
    // El punto arranca bajo el dedo y se aparta de ahí: un toque seco no mueve
    // el puntero, solo hace clic.
    const box = event.currentTarget.getBoundingClientRect()
    radius.current = Math.max(60, Math.min(box.width, box.height) / 2 - 34)
    origin.current = { x: event.clientX, y: event.clientY }
    travel.current = { x: 0, y: 0 }
    paint()
    moved.current = 0
    active.current = true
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
      const dx = point.clientX - origin.current.x
      const dy = point.clientY - origin.current.y
      const limit = radius.current
      // El punto se queda dentro del aro: al llegar al borde la tele sigue
      // corriendo sin tener que arrastrar más.
      const length = Math.hypot(dx, dy)
      const scale = length > limit ? limit / length : 1
      const nx = dx * scale
      const ny = dy * scale
      moved.current += Math.abs(nx - travel.current.x) + Math.abs(ny - travel.current.y)
      travel.current = { x: nx, y: ny }
    }
    paint()
  }

  const onUp = () => {
    if (!active.current) return
    active.current = false
    const tapped = moved.current < 12
    travel.current = { x: 0, y: 0 }
    paint()
    setTouched(false)
    if (tapped) {
      buzz(14)
      setLast('clic')
      send({ k: 'click' })
    }
  }

  if (!config) {
    return (
      <main className="remote remote--empty">
        <p className="brandline">
          <span className="wordmark">MauriceTV</span>
          <span className="brand">mando</span>
        </p>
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
        <p className="brandline">
          <span className="wordmark">MauriceTV</span>
          <span className="brand">mando</span>
        </p>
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
        <>
          <div className="touch-stage">
            <div
              className={`pad${touched ? ' is-touched' : ''}`}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              role="application"
              aria-label="Touchpad: desliza como un joystick y toca para hacer clic"
            >
              <span className="pad-grid" aria-hidden="true" />
              <span ref={knobRef} className="reticle" aria-hidden="true" />
              <span className="pad-hint">Desliza · toca para clic</span>
            </div>
            <div className="scroll" role="group" aria-label="Desplazar la ventana de la tele">
              <button
                type="button"
                onPointerDown={() => startScroll(-180)}
                onPointerUp={stopScroll}
                onPointerCancel={stopScroll}
                onPointerLeave={stopScroll}
                aria-label="Subir"
              >
                ↑
              </button>
              <button
                type="button"
                onPointerDown={() => startScroll(180)}
                onPointerUp={stopScroll}
                onPointerCancel={stopScroll}
                onPointerLeave={stopScroll}
                aria-label="Bajar"
              >
                ↓
              </button>
            </div>
          </div>
          <label className="sens">
            <span>Sensibilidad</span>
            <input
              type="range"
              min={0.4}
              max={2.4}
              step={0.1}
              value={sens}
              onChange={(event) => changeSens(Number(event.target.value))}
              aria-label="Sensibilidad del touchpad y del giroscopio"
            />
            <b>{sens.toFixed(1)}×</b>
          </label>
          <button
            type="button"
            className={`gyro${gyroOn ? ' is-on' : ''}`}
            onPointerDown={() => void startGyro()}
            onPointerUp={stopGyro}
            onPointerCancel={stopGyro}
            onPointerLeave={stopGyro}
            aria-label="Mantén pulsado y mueve el móvil para mover el puntero"
          >
            Giro <span>{gyroOn ? 'mueve el móvil' : 'mantén y mueve'}</span>
          </button>
          {gyroMsg && <p className="gyro-msg">{gyroMsg}</p>}
        </>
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

      {/* El teclado del móvil escribe en el campo que tenga el foco en la tele:
          buscador, usuario, contraseña o un PIN. */}
      <form
        className="typebar"
        onSubmit={(event) => {
          event.preventDefault()
          buzz()
          setLast('enter')
          send({ k: 'key', v: 'Enter' })
        }}
      >
        <input
          value={draft}
          onChange={(event) => typeIn(event.target.value)}
          placeholder="Escribe en el campo activo…"
          aria-label="Texto para el campo que tenga el foco en la tele"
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
            if (!draft) return
            buzz()
            setLast('borrar')
            send({ k: 'erase' })
            setDraft(draft.slice(0, -1))
          }}
        >
          ⌫
        </button>
        <button type="submit" className="type-send" aria-label="Enter en la tele">
          Enter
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
        <button
          type="button"
          className="action"
          onClick={() => {
            buzz()
            setLast('inicio')
            send({ k: 'home' })
          }}
        >
          Inicio
        </button>
        <button type="button" className="action" onClick={() => press('Backspace', 'atrás')}>
          Atrás
        </button>
        <button type="button" className="action action--ok" onClick={() => press('Enter', 'ok')}>
          Elegir
        </button>
      </div>

      <footer className="foot">
        <span>{last ? `Enviado: ${last}` : 'Desliza para mover el puntero'}</span>
        <span className="host">
          sala {config.s} · build {__COMMIT__}
        </span>
        <span>{diag}</span>
      </footer>

      {intro && (
        <div className="intro" aria-hidden="true">
          <strong className="intro-word">MauriceTV</strong>
          <span className="intro-line" />
        </div>
      )}
    </main>
  )
}
