import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import jsQR from 'jsqr'
import './extra-field.css'
import { APPS } from './apps'
import { rememberRoom, rememberedRoom, startRoom } from './room'
import type { Command, Focus, Room } from './room'

type Mode = 'touch' | 'keys' | 'apps'
type Key = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight' | 'Enter' | 'Backspace' | ' '
type Config = { s: string }

const SENS_KEY = 'mando.sens'
const GYRO_KEY = 'mando.gyro'
const MODE_KEY = 'mando.mode'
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
  const [scrollDir, setScrollDir] = useState(0)
  const [scanMsg, setScanMsg] = useState<string | null>(null)
  const [camera, setCamera] = useState(false)
  // Campo con el foco en la tele: dice donde escribe el mando.
  const [focus, setFocus] = useState<Focus | null>(null)
  // Las mismas letras del arranque de la tele, al abrir el mando.
  const [intro, setIntro] = useState(true)

  const roomRef = useRef<Room | null>(null)
  const knobRef = useRef<HTMLSpanElement | null>(null)
  const origin = useRef({ x: 0, y: 0 })
  const travel = useRef({ x: 0, y: 0 })
  const radius = useRef(120)
  const moved = useRef(0)
  const active = useRef(false)
  const gyroSensRef = useRef(gyroSens)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const holdTimer = useRef<{ delay: number; loop: number | null } | null>(null)
  // `wanted` es lo que pide el dedo: el permiso de iOS tarda y puede contestar
  // después de soltar, así que sin esto el giro se quedaría encendido.
  const gyro = useRef<{ wanted: boolean; last: { beta: number; gamma: number } | null }>({
    wanted: false,
    last: null,
  })

  useEffect(() => {
    if (!config) return
    const session = startRoom('mando', config.s, {
      onLive: setOnline,
      onState: setPlaying,
      onFocus: setFocus,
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

  // Al cambiar de campo en la tele, la caja del mando empieza vacía: si no, el
  // PIN de un campo se escribe en el siguiente.
  const fieldKey = focus ? `${focus.label}|${focus.kind}|${focus.max}` : ''
  useEffect(() => {
    setDraft('')
  }, [fieldKey])

  const send = useCallback((command: Command) => {
    roomRef.current?.send(command)
  }, [])
