import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import jsQR from 'jsqr'
import { APPS } from './apps'
import { giroAPuntero, ritmoAPuntero } from './giro.mjs'
import { rememberRoom, rememberedRoom, startRoom } from './room'
import type { Command, Focus, Room } from './room'

type Mode = 'touch' | 'keys' | 'apps'
type Key = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight' | 'Enter' | 'Backspace' | ' '
type Config = { s: string }

const SENS_KEY = 'mando.sens'
const GYRO_KEY = 'mando.gyro'
const MODE_KEY = 'mando.mode'
// El interruptor del giro: en alguna tele el sensor mueve el puntero al revés.
const INVERTIR_KEY = 'mando.giro.invertir'
// Puntero de la tele a fondo de joystick: unos 1100 px por segundo.
const SPEED = 1100
// Giroscopio: grados de giro a píxeles, por cada punto de su ganancia.
const TILT = 22

function readNumber(key: string, fallback: number, min: number, max: number): number {
  const raw = Number(localStorage.getItem(key))
  return Number.isFinite(raw) && raw >= min && raw <= max ? raw : fallback
}

function readMode(): Mode {
  const saved = localStorage.getItem(MODE_KEY)
  return saved === 'keys' || saved === 'apps' || saved === 'touch' ? saved : 'touch'
}

// El QR de la tele es el enlace del mando con ?s=sala: también vale la sala suelta.
function roomFromQr(text: string): string | null {
  if (/^[a-z0-9]{8,20}$/.test(text)) return text
  try {
    const room = new URL(text).searchParams.get('s')
    return room && /^[a-z0-9]{8,20}$/.test(room) ? room : null
  } catch {
    return null
  }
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
  const [config, setConfig] = useState<Config | null>(readConfig)
  const [mode, setMode] = useState<Mode>(readMode)
  const [online, setOnline] = useState(false)
  const [touched, setTouched] = useState(false)
  const [last, setLast] = useState('')
  const [playing, setPlaying] = useState<boolean | null>(null)
  const [diag, setDiag] = useState('P2P: arrancando')
  const [draft, setDraft] = useState('')
  const [sens, setSens] = useState(() => readNumber(SENS_KEY, 1, 0.4, 2.4))
  const [gyroSens, setGyroSens] = useState(() => readNumber(GYRO_KEY, 1, 0.4, 3))
  const [gyroOn, setGyroOn] = useState(false)
  const [gyroMsg, setGyroMsg] = useState<string | null>(null)
  // «Al revés»: cambia el signo del giro y se queda guardado en el móvil.
  const [gyroInvierte, setGyroInvierte] = useState(
    () => localStorage.getItem(INVERTIR_KEY) === 'si',
  )
  const [scrollDir, setScrollDir] = useState(0)
  const [scanMsg, setScanMsg] = useState<string | null>(null)
  const [camera, setCamera] = useState(false)
  // Código de sala a mano: el QR de la tele no siempre se deja leer.
  const [code, setCode] = useState('')
  // Zoom de la cámara: el QR sale pequeño de lejos y hay que poder acercarlo.
  // Arranca a 1×: con el recorte de 2× se pierden los códigos descentrados.
  const [zoom, setZoom] = useState(1)
  const [zoomMax, setZoomMax] = useState(4)
  const [zoomFisico, setZoomFisico] = useState(false)
  // Campo con el foco en la tele: dice donde escribe el mando.
  const [focus, setFocus] = useState<Focus | null>(null)
  // Las mismas letras del arranque de la tele, al abrir el mando.
  const [intro, setIntro] = useState(true)
  // Piel nueva: la manda el panel por el canal, siempre, porque el mando es
  // otro origen.
  const [piel, setPiel] = useState(false)
  // Color del mundo que tiene el foco en la tele (lo manda el panel).
  const [tinte, setTinte] = useState<string | null>(null)

  const roomRef = useRef<Room | null>(null)
  const knobRef = useRef<HTMLSpanElement | null>(null)
  const origin = useRef({ x: 0, y: 0 })
  const travel = useRef({ x: 0, y: 0 })
  const radius = useRef(120)
  const moved = useRef(0)
  const active = useRef(false)
  const gyroSensRef = useRef(gyroSens)
  const gyroInvierteRef = useRef(gyroInvierte)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  // Cuánto se recorta el centro al leer (si la cámara no tiene zoom propio).
  // Empieza a 1×: el QR entero cabe y se ve aunque no esté en el centro.
  const zoomRef = useRef(1)
  const holdTimer = useRef<{ delay: number; loop: number | null } | null>(null)
  // `wanted` es lo que pide el dedo: el permiso de iOS tarda y puede contestar
  // después de soltar, así que sin esto el giro se quedaría encendido.
  const gyro = useRef<{
    wanted: boolean
    last: { beta: number; gamma: number } | null
    seen: boolean
    // Quién mueve el puntero: si el móvil manda giro y velocidad de giro, las
    // dos fuentes no suman (el puntero iría al doble).
    origen: 'giro' | 'ritmo' | null
  }>({
    wanted: false,
    last: null,
    seen: false,
    origen: null,
  })

  useEffect(() => {
    if (!config) return
    const session = startRoom('mando', config.s, {
      onLive: setOnline,
      onState: setPlaying,
      onFocus: setFocus,
      onSkin: setPiel,
      onTinte: (_app, color) => setTinte(color),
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
    gyroSensRef.current = gyroSens
  }, [gyroSens])

  useEffect(() => {
    gyroInvierteRef.current = gyroInvierte
  }, [gyroInvierte])

  // Al cambiar de campo en la tele, la caja del mando empieza vacía: si no, el
  // PIN de un campo se escribe en el siguiente.
  const fieldKey = focus ? `${focus.label}|${focus.kind}|${focus.max}` : ''
  useEffect(() => {
    setDraft('')
  }, [fieldKey])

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

  // Scroll con rueda: arranca suave y acelera mientras se mantiene, en vez de
  // saltos fijos, así la ventana se mueve como con un ratón.
  useEffect(() => {
    if (!scrollDir) return
    let raf = 0
    let speed = 220
    let prev = performance.now()
    const loop = (now: number) => {
      const dt = Math.min(64, Math.max(0, now - prev)) / 1000
      prev = now
      speed = Math.min(2200, speed + 1800 * dt)
      send({ k: 'scroll', dy: scrollDir * speed * dt })
      raf = window.requestAnimationFrame(loop)
    }
    raf = window.requestAnimationFrame(loop)
    return () => window.cancelAnimationFrame(raf)
  }, [scrollDir, send])

  const changeSens = (value: number) => {
    setSens(value)
    localStorage.setItem(SENS_KEY, String(value))
  }

  const changeGyroSens = (value: number) => {
    setGyroSens(value)
    localStorage.setItem(GYRO_KEY, String(value))
  }

  // El interruptor no pide permiso ni reinicia el sensor: solo cambia el signo
  // en lo que llega, así se puede probar con el giro ya encendido.
  const changeGyroInvierte = (on: boolean) => {
    setGyroInvierte(on)
    gyroInvierteRef.current = on
    localStorage.setItem(INVERTIR_KEY, on ? 'si' : 'no')
  }

  const chooseMode = (next: Mode) => {
    setMode(next)
    localStorage.setItem(MODE_KEY, next)
  }

  const buzz = (ms = 10) => {
    if ('vibrate' in navigator) navigator.vibrate?.(ms)
  }

  const press = (key: Key, label: string) => {
    setLast(label)
    buzz()
    send({ k: 'key', v: key })
  }

  // Cruceta: un toque manda una flecha; mantenerla repite hasta soltar.
  const startHold = (key: Key, label: string) => {
    press(key, label)
    stopHold()
    const delay = window.setTimeout(() => {
      if (!holdTimer.current) return
      holdTimer.current.loop = window.setInterval(() => send({ k: 'key', v: key }), 110)
    }, 380)
    holdTimer.current = { delay, loop: null }
  }

  const stopHold = () => {
    const current = holdTimer.current
    if (!current) return
    window.clearTimeout(current.delay)
    if (current.loop) window.clearInterval(current.loop)
    holdTimer.current = null
  }

  // Volumen del sistema de la tele, no el del reproductor de la web.
  const volume = (value: 'up' | 'down' | 'mute') => {
    buzz()
    setLast(value === 'mute' ? 'silencio' : `volumen ${value === 'up' ? '+' : '−'}`)
    send({ k: 'vol', v: value })
  }

  // Giroscopio: con el botón encendido, girar el móvil mueve el puntero. El
  // primer evento solo marca la referencia, así que no salta al empezar.
  // La ganancia es suya: girar el móvil no tiene por qué ir a la velocidad
  // a la que se desliza el dedo.
  const tilt = useCallback(
    (event: DeviceOrientationEvent) => {
      const { beta, gamma } = event
      if (beta === null || gamma === null) return
      const previous = gyro.current.last
      gyro.current.last = { beta, gamma }
      if (!gyro.current.seen) {
        gyro.current.seen = true
        setGyroMsg(null)
      }
      if (!previous) return
      // El móvil cuenta el giro al revés que la mano: subirlo bajaba el puntero.
      const { dx, dy } = giroAPuntero(
        previous,
        { beta, gamma },
        TILT * gyroSensRef.current,
        gyroInvierteRef.current,
      )
      // Dos eventos iguales (al escuchar también el absoluto) dan 0 y no suman.
      if (Math.abs(dx) < 0.4 && Math.abs(dy) < 0.4) return
      // Si ya manda la velocidad de giro, no se suman las dos fuentes.
      if (gyro.current.origen === 'ritmo') return
      gyro.current.origen = 'giro'
      send({ k: 'ptr', dx, dy })
    },
    [send],
  )

  // Algunos Android solo mandan la velocidad de giro (devicemotion): se pasa
  // a píxeles aquí, así el giro también mueve el puntero.
  const motion = useCallback(
    (event: DeviceMotionEvent) => {
      const rate = event.rotationRate
      if (!rate) return
      const beta = rate.beta ?? 0
      const gamma = rate.gamma ?? 0
      if (!gyro.current.seen) {
        gyro.current.seen = true
        setGyroMsg(null)
      }
      if (Math.abs(beta) < 0.2 && Math.abs(gamma) < 0.2) return
      // El mismo sentido que el giroscopio: los dos mueven el puntero al derecho.
      const { dx, dy } = ritmoAPuntero(
        { beta, gamma },
        TILT * gyroSensRef.current * 0.05,
        gyroInvierteRef.current,
      )
      // Una sola fuente mueve el puntero: si ya va el giroscopio, no suma.
      if (gyro.current.origen === 'giro') return
      gyro.current.origen = 'ritmo'
      send({ k: 'ptr', dx, dy })
    },
    [send],
  )

  const stopGyro = useCallback(() => {
    gyro.current = { wanted: false, last: null, seen: false, origen: null }
    setGyroOn(false)
    setGyroMsg(null)
    window.removeEventListener('deviceorientation', tilt)
    window.removeEventListener('deviceorientationabsolute', tilt as EventListener)
    window.removeEventListener('devicemotion', motion)
  }, [tilt, motion])

  const startGyro = async () => {
    // Un toque enciende y otro apaga: mantener pulsado no dejaba al iPhone
    // pedir el permiso (solo se pide dentro de un toque de verdad).
    if (gyro.current.wanted) {
      stopGyro()
      return
    }
    gyro.current.wanted = true
    const sensors = (
      window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }
    ).DeviceOrientationEvent
    if (!sensors) {
      gyro.current.wanted = false
      setGyroMsg(
        'Este navegador no tiene sensor de giro. Abre el mando en Chrome (Android) o Safari (iPhone), no dentro de otra app.',
      )
      return
    }
    // iOS pide permiso dentro de un toque: este botón es un clic. Una vez
    // negado, sigue negado hasta que se cambie a mano en los ajustes del sitio.
    if (typeof sensors.requestPermission === 'function') {
      try {
        const state = await sensors.requestPermission()
        if (state !== 'granted') {
          gyro.current.wanted = false
          setGyroMsg(
            'El iPhone no ha dado el permiso. Ajustes → Safari → Movimiento y orientación → Permitir, y recarga.',
          )
          return
        }
      } catch {
        gyro.current.wanted = false
        setGyroMsg('iOS no ha mostrado el permiso. Recarga la página y vuelve a tocar «Giro».')
        return
      }
    }
    if (!gyro.current.wanted) return
    gyro.current = { wanted: true, last: null, seen: false, origen: null }
    setGyroOn(true)
    setGyroMsg('Girando…')
    window.addEventListener('deviceorientation', tilt)
    // Algunos Android solo mandan el absoluto: los dos a la vez no duplican
    // el movimiento porque dos eventos iguales dan 0.
    window.addEventListener('deviceorientationabsolute', tilt as EventListener)
    window.addEventListener('devicemotion', motion)
    // Si en un segundo no llega nada, se dice: no se finge que funciona.
    window.setTimeout(() => {
      if (!gyro.current.wanted || gyro.current.seen) return
      setGyroMsg(
        'El móvil no manda el giro (ni orientación ni velocidad). Ábrelo en Chrome o Safari, no dentro de otra app, y en iPhone permite Movimiento en Ajustes → Safari.',
      )
    }, 1200)
  }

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

  const joinRoom = (room: string) => {
    rememberRoom(room)
    window.history.replaceState({}, '', `${window.location.pathname}?s=${room}`)
    setConfig({ s: room })
    setScanMsg(null)
    setCamera(false)
  }

  const closeCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    setCamera(false)
  }

  // Acerca el zoom de verdad si la cámara lo tiene; si no, amplía el recorte
  // del centro al leer el QR.
  const changeZoom = (value: number) => {
    setZoom(value)
    if (!zoomFisico) {
      zoomRef.current = value
      return
    }
    const track = streamRef.current?.getVideoTracks()[0]
    void track?.applyConstraints({ advanced: [{ zoom: value } as never] }).catch(() => {})
  }

  // Cámara en vivo: lee el QR sin sacar una foto, un fotograma cada ~220 ms.
  const openCamera = async () => {
    closeCamera()
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanMsg('Este navegador no deja usar la cámara: usa «Con una foto».')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      })
      streamRef.current = stream
      setScanMsg(null)
      setCamera(true)
      // Si la cámara tiene zoom de verdad, se usa (amplía los píxeles de al
      // lado, no solo el recorte); si no, el recorte del centro hace lo mismo.
      const track = stream.getVideoTracks()[0]
      const caps = track?.getCapabilities?.() as { zoom?: { max?: number } } | undefined
      const max = Number(caps?.zoom?.max ?? 1)
      if (track && max > 1) {
        setZoomFisico(true)
        setZoomMax(max)
        const inicial = Math.min(max, 1)
        setZoom(inicial)
        // El recorte de una sesión anterior no se suma al zoom de la cámara.
        zoomRef.current = 1
        void track
          .applyConstraints({
            advanced: [{ zoom: inicial } as never, { focusMode: 'continuous' } as never],
          })
          .catch(() => {})
      } else {
        setZoomFisico(false)
        setZoomMax(4)
        setZoom(1)
        zoomRef.current = 1
      }
    } catch {
      setScanMsg('No se pudo abrir la cámara. Da permiso, o entra con el código de sala.')
    }
  }

  useEffect(() => {
    if (!camera) return
    const video = videoRef.current
    const stream = streamRef.current
    if (!video || !stream) return
    video.srcObject = stream
    void video.play().catch(() => {})
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { willReadFrequently: true })
    let raf = 0
    let last = 0
    const loop = (now: number) => {
      if (now - last > 220 && video.videoWidth && context) {
        last = now
        // Se recorta el centro según el zoom (si la cámara no tiene uno
        // propio): un QR lejos se ve al doble. El fotograma que se lee sigue
        // siendo de 800 px como mucho, así el móvil no se calienta ni pierde
        // fotogramas.
        const zoom = zoomRef.current
        const ancho = video.videoWidth / zoom
        const alto = video.videoHeight / zoom
        const x = (video.videoWidth - ancho) / 2
        const y = (video.videoHeight - alto) / 2
        const scale = Math.min(1, 800 / Math.max(ancho, alto))
        canvas.width = Math.round(ancho * scale)
        canvas.height = Math.round(alto * scale)
        context.drawImage(video, x, y, ancho, alto, 0, 0, canvas.width, canvas.height)
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
        const code = jsQR(pixels.data, pixels.width, pixels.height)
        const room = code ? roomFromQr(code.data) : null
        if (room) {
          joinRoom(room)
          return
        }
      }
      raf = window.requestAnimationFrame(loop)
    }
    raf = window.requestAnimationFrame(loop)
    return () => window.cancelAnimationFrame(raf)
    // joinRoom es estable para este uso: solo cambia estados.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera])

  // Una foto también vale: para cuando la cámara no deja o hay poca luz.
  const scanFile = (file: File) => {
    setScanMsg('Leyendo el QR…')
    const image = new Image()
    image.onload = () => {
      const canvas = document.createElement('canvas')
      // Una foto de la tele es enorme: 1600 px sobran para leer el QR.
      const scale = Math.min(1, 1600 / Math.max(image.width, image.height))
      canvas.width = Math.round(image.width * scale)
      canvas.height = Math.round(image.height * scale)
      const context = canvas.getContext('2d')
      if (!context) {
        setScanMsg('No se pudo leer la foto')
        return
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
      const code = jsQR(pixels.data, pixels.width, pixels.height)
      URL.revokeObjectURL(image.src)
      const room = code ? roomFromQr(code.data) : null
      if (!code) {
        setScanMsg('No veo el QR: acerca la cámara, de frente y sin reflejos')
        return
      }
      if (!room) {
        setScanMsg('Ese QR no es del mando de MauriceTV')
        return
      }
      joinRoom(room)
    }
    image.onerror = () => {
      URL.revokeObjectURL(image.src)
      setScanMsg('No se pudo abrir la foto')
    }
    image.src = URL.createObjectURL(file)
  }

  useEffect(() => {
    return () => {
      window.removeEventListener('deviceorientation', tilt)
      window.removeEventListener('deviceorientationabsolute', tilt as EventListener)
      window.removeEventListener('devicemotion', motion)
      stopHold()
      streamRef.current?.getTracks().forEach((track) => track.stop())
    }
  }, [tilt, motion])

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
      // Un toque hace clic donde está el puntero; si no se ha movido, el panel
      // elige el mundo con el foco (así se selecciona sin apuntar).
      send({ k: 'click' })
    }
  }

  const fileScan = (
    <label className="scan scan--ghost">
      Con una foto
      <input
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) scanFile(file)
          event.target.value = ''
        }}
      />
    </label>
  )

  const cameraView = camera && (
    <div className="camera">
      <video ref={videoRef} playsInline muted />
      <span className="camera-frame" aria-hidden="true" />
      <p className="camera-hint">Apunta al QR de la tele</p>
      <label className="camera-zoom">
        <span aria-hidden="true">Zoom</span>
        <input
          type="range"
          min={1}
          max={zoomMax}
          step={0.25}
          value={zoom}
          onChange={(event) => changeZoom(Number(event.target.value))}
          aria-label="Zoom de la cámara para leer el QR"
        />
        <b>{zoom.toFixed(1)}×</b>
      </label>
      <button type="button" onClick={closeCamera}>
        Cancelar
      </button>
    </div>
  )

  // Los logos de los mini mundos llegan como SVG: hasta que estan, su hueco
  // brilla con un esqueleto en vez de dejar ocho huecos vacios.
  const [logosListos, setLogosListos] = useState(false)
  useEffect(() => {
    let vivos = 0
    const imagenes = APPS.map((app) => {
      const imagen = new Image()
      imagen.onload = imagen.onerror = () => {
        vivos += 1
        if (vivos >= APPS.length) setLogosListos(true)
      }
      imagen.src = app.logo
      return imagen
    })
    return () => {
      for (const imagen of imagenes) imagen.onload = imagen.onerror = null
    }
  }, [])

  // El mando tambien se estira en el borde, como la tele.
  useEffect(() => {
    let soltar: (() => void) | undefined
    void import('./elastico.mjs').then(({ atarElastico }) => {
      const raiz = document.querySelector<HTMLElement>('.remote:not(.remote--empty)')
      if (raiz) soltar = atarElastico(raiz)
    })
    return () => soltar?.()
  }, [config])

  if (!config) {
    return (
      <main className="remote remote--empty">
        <p className="brandline">
          <span className="wordmark">MauriceTV</span>
          <span className="brand">mando</span>
        </p>
        <h1>Escanea el QR</h1>
        <p className="copy">
          Apunta con la cámara al código que sale en la tele y el mando se queda enlazado. Luego lo
          puedes añadir a la pantalla de inicio: sin instalar nada, ni cuenta, ni la misma wifi.
        </p>
        <div className="scan-row">
          <button type="button" className="scan" onClick={() => void openCamera()}>
            Escanear con la cámara
          </button>
          {fileScan}
        </div>
        <p className="or">o entra con el código que sale en la tele</p>
        <form
          className="join"
          onSubmit={(event) => {
            event.preventDefault()
            const room = roomFromQr(code.trim().toLowerCase())
            if (!room) {
              setScanMsg('El código tiene de 8 a 20 letras o números')
              return
            }
            joinRoom(room)
          }}
        >
          <input
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="Código de sala"
            aria-label="Código de sala de la tele"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
          />
          <button type="submit">Entrar</button>
        </form>
        {scanMsg && <p className="scan-msg">{scanMsg}</p>}
        {cameraView}
      </main>
    )
  }

  return (
    <main
      className={`remote${piel ? ' remote--piel' : ''}`}
      style={{ ['--tinte' as string]: tinte ?? 'transparent' }}
    >
      <header className="head">
        <p className="brandline">
          <span className="wordmark">MauriceTV</span>
          <span className="brand">mando</span>
        </p>
        <div className="head-actions">
          <div className={`status${online ? ' is-on' : ''}`}>
            <span className="dot" />
            {online ? 'Enlazado' : 'Conectando'}
          </div>
          <button
            type="button"
            className="scan-key"
            aria-label="Escanear el QR de la tele"
            onClick={() => void openCamera()}
          >
            QR
          </button>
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
            onClick={() => chooseMode(id)}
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
              {(
                [
                  [-1, '↑', 'Subir'],
                  [1, '↓', 'Bajar'],
                ] as [number, string, string][]
              ).map(([dir, glyph, label]) => (
                <button
                  key={label}
                  type="button"
                  onPointerDown={() => {
                    buzz(6)
                    setScrollDir(dir)
                  }}
                  onPointerUp={() => setScrollDir(0)}
                  onPointerCancel={() => setScrollDir(0)}
                  onPointerLeave={() => setScrollDir(0)}
                  aria-label={label}
                >
                  {glyph}
                </button>
              ))}
            </div>
          </div>
          <div className="senses">
            <label className="sens">
              <span>Dedo</span>
              <input
                type="range"
                min={0.4}
                max={2.4}
                step={0.1}
                value={sens}
                onChange={(event) => changeSens(Number(event.target.value))}
                aria-label="Sensibilidad del touchpad"
              />
              <b>{sens.toFixed(1)}×</b>
            </label>
            <label className="sens">
              <span>Giro</span>
              <input
                type="range"
                min={0.4}
                max={3}
                step={0.1}
                value={gyroSens}
                onChange={(event) => changeGyroSens(Number(event.target.value))}
                aria-label="Ganancia del giroscopio"
              />
              <b>{gyroSens.toFixed(1)}×</b>
            </label>
            <label className="sens sens--invertir">
              <span>Al revés</span>
              <input
                type="checkbox"
                checked={gyroInvierte}
                onChange={(event) => changeGyroInvierte(event.target.checked)}
                aria-label="Invertir el giro: si el móvil mueve el puntero al revés"
              />
              <b>{gyroInvierte ? 'sí' : 'no'}</b>
            </label>
          </div>
          <button
            type="button"
            className={`gyro${gyroOn ? ' is-on' : ''}`}
            onClick={() => void startGyro()}
            aria-pressed={gyroOn}
            aria-label="Enciende o apaga el giro del móvil"
          >
            Giro <span>{gyroOn ? 'encendido · toca para parar' : 'toca para encender'}</span>
          </button>
          {gyroMsg && <p className="gyro-msg">{gyroMsg}</p>}
        </>
      )}

      {mode === 'keys' && (
        <div className="dpad">
          {(
            [
              ['ArrowUp', 'arriba', '↑', 'key up'],
              ['ArrowLeft', 'izquierda', '←', 'key left'],
              ['Enter', 'ok', 'OK', 'key ok'],
              ['ArrowRight', 'derecha', '→', 'key right'],
              ['ArrowDown', 'abajo', '↓', 'key down'],
            ] as [Key, string, string, string][]
          ).map(([key, label, glyph, className]) => (
            <button
              key={label}
              type="button"
              className={className}
              onPointerDown={() => startHold(key, label)}
              onPointerUp={stopHold}
              onPointerCancel={stopHold}
              onPointerLeave={stopHold}
              onClick={(event) => {
                if (event.detail === 0) press(key, label)
              }}
              aria-label={label}
            >
              {glyph}
            </button>
          ))}
        </div>
      )}

      {mode === 'apps' && (
        <div className={`apps${logosListos ? ' is-listo' : ''}`}>
          {APPS.map((app) => (
            <button
              key={app.id}
              type="button"
              className="app"
              style={{ ['--marca' as string]: app.marca }}
              onClick={() => {
                buzz()
                setLast(`abrir ${app.name}`)
                send({ k: 'app', id: app.id })
              }}
            >
              {/* El logo va como máscara: toma la forma del SVG y el color del texto. */}
              <i
                className="app__logo"
                aria-hidden="true"
                style={{ ['--logo' as string]: `url(${app.logo})` }}
              />
              <span>{app.name}</span>
            </button>
          ))}
        </div>
      )}

      {/* Dónde escribe el mando: sin esto, el PIN de un campo se iba al siguiente. */}
      {focus && (
        <p className="field">
          {focus.kind === 'password' ? 'Escribiendo en el campo oculto' : `Escribiendo en «${focus.label}»`}
          {focus.max > 0 ? ` · ${focus.max} caracteres` : ''}
        </p>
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

      {/* Play y Pausa no funcionan en todas las apps: fuera. El estado lo dice
          la tele, y el toque en el centro del touchpad sigue pausando el vídeo. */}
      <div className="media">
        <span className={`media-state${playing ? ' is-on' : ''}`}>
          {playing === null
            ? 'Sin datos de la tele'
            : playing
              ? 'La tele está reproduciendo'
              : 'La tele está en pausa'}
        </span>
      </div>

      <div className="vol" role="group" aria-label="Volumen de la tele">
        <button type="button" onClick={() => volume('down')} aria-label="Bajar el volumen">
          Vol −
        </button>
        <button type="button" onClick={() => volume('mute')}>
          Mudo
        </button>
        <button type="button" onClick={() => volume('up')} aria-label="Subir el volumen">
          Vol +
        </button>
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
      </div>

      <footer className="foot">
        <span>{last ? `Enviado: ${last}` : 'Desliza para mover el puntero'}</span>
        <span className="host">
          sala {config.s} · build {__COMMIT__}
        </span>
        <span>{diag}</span>
        {scanMsg && <span className="scan-msg">{scanMsg}</span>}
      </footer>

      {cameraView}

      {intro && (
        <div className="intro" aria-hidden="true">
          <strong className="intro-word">MauriceTV</strong>
          <span className="intro-line" />
        </div>
      )}
    </main>
  )
}
