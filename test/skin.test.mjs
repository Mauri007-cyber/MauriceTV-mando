// Pruebas del mando sin navegador: la piel la manda el panel por el canal y
// los cuatro controles de siempre se quedan igual.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const src = fileURLToPath(new URL('../src/', import.meta.url))
const leer = (fichero) => readFileSync(join(src, fichero), 'utf8')
// Sin comentarios: nombrar un selector para decir que no se toca no cuenta.
const piel = leer('skin.css').replace(/\/\*[\s\S]*?\*\//g, '')
const remoto = leer('Remote.tsx')
const sala = leer('room.ts')

test('la piel no toca el touchpad, OK, Atras ni Inicio', () => {
  for (const selector of ['pad', 'pad-grid', 'pad-hint', 'reticle', 'scroll', 'key', 'action']) {
    assert.doesNotMatch(piel, new RegExp(`\\.${selector}(?![\\w-])`), `la piel estiliza .${selector}`)
  }
})

test('cada regla de la piel cuelga de .remote--piel', () => {
  const sueltas = [...piel.matchAll(/(^|})\s*([^{}@]+)\{/g)]
    .map((m) => m[2].trim())
    .filter((selectores) => selectores && !selectores.split(',').every((uno) => uno.trim().startsWith('.remote--piel')))
  assert.deepEqual(sueltas, [], `reglas de la piel sin .remote--piel: ${sueltas.join(' | ')}`)
})

test('el mando se tine con el color del mundo que tiene el foco', () => {
  assert.match(remoto, /onTinte: \(_app, color\) => setTinte\(color\)/)
  assert.match(sala, /message\.t === 'tinte'/)
  assert.match(remoto, /\['--tinte' as string\]: tinte \?\? 'transparent'/)
})

test('la piel del mando no toca el touchpad ni los controles', () => {
  assert.match(piel, /\.remote--piel \.app \{/)
})

test('el mando enciende la piel solo si el panel se lo dice', () => {
  assert.match(remoto, /const \[piel, setPiel\] = useState\(false\)/)
  assert.match(remoto, /onSkin: setPiel/)
  assert.match(remoto, /className=\{`remote\$\{piel \? ' remote--piel' : ''\}`\}/)
  assert.match(sala, /onSkin\?: \(on: boolean\) => void/)
  assert.match(sala, /message\.t === 'skin'/)
})

test('el esqueleto de los mini mundos y el estiramiento del borde', async () => {
  const { estirar } = await import('../src/elastico.mjs')
  assert.equal(estirar(0), 0)
  assert.ok(estirar(30) > 0 && estirar(3000) > estirar(30))
  const remote = readFileSync(join(src, 'Remote.tsx'), 'utf8')
  assert.match(remote, /<div className=\{`apps\$\{logosListos \? ' is-listo' : ''\}`\}>/)
  assert.match(remote, /import\('\.\/elastico\.mjs'\)/)
  const css = readFileSync(join(src, 'styles.css'), 'utf8')
  assert.match(css, /\.apps:not\(\.is-listo\) \.app__logo::after/)
  assert.match(css, /prefers-reduced-motion/)
  assert.match(css, /\.remote \{\n  overscroll-behavior: none;/)
})

test('el giro del móvil mueve el puntero al derecho', async () => {
  const { giroAPuntero, ritmoAPuntero } = await import('../src/giro.mjs')
  // Los dos ejes no llevan el mismo signo: subir el móvil mueve el puntero
  // arriba con beta tal cual, y girarlo a la derecha lo mueve a la derecha
  // con gamma cambiado. Antes iban los dos igual (y antes los dos negados):
  // con uno de los dos signos, arriba y abajo o los lados salían al revés.
  const { dx, dy } = giroAPuntero({ beta: 0, gamma: 0 }, { beta: 10, gamma: 12 }, 22)
  assert.equal(dx, -12 * 22, `girar a la derecha tiene que llevar el puntero a la derecha: ${dx}`)
  assert.equal(dy, 10 * 22, `subir el móvil tiene que subir el puntero: ${dy}`)
  // La velocidad de giro (Android) mueve en el mismo sentido que el giroscopio.
  const ritmo = ritmoAPuntero({ beta: -30, gamma: 8 }, 22)
  assert.equal(ritmo.dx, -8 * 22)
  assert.equal(ritmo.dy, -30 * 22)
  // Por defecto va al derecho; el interruptor «Al revés» cambia el signo de
  // los dos ejes para la tele en la que el sensor va al contrario.
  const rev = giroAPuntero({ beta: 0, gamma: 0 }, { beta: 10, gamma: 12 }, 22, true)
  assert.equal(rev.dx, 12 * 22)
  assert.equal(rev.dy, -10 * 22)
  const ritmoRev = ritmoAPuntero({ beta: -30, gamma: 8 }, 22, true)
  assert.equal(ritmoRev.dx, 8 * 22)
  assert.equal(ritmoRev.dy, 30 * 22)
  // El interruptor se ve en el mando y se queda guardado en el móvil.
  assert.match(remoto, /const INVERTIR_KEY = 'mando\.giro\.invertir'/)
  assert.match(remoto, /localStorage\.setItem\(INVERTIR_KEY, on \? 'si' : 'no'\)/)
  assert.match(remoto, /aria-label="Invertir el giro: si el móvil mueve el puntero al revés"/)
  assert.match(remoto, /gyroInvierteRef\.current/)
})

test('el mando entra con el código de sala, no solo con el QR', () => {
  assert.match(remoto, /className="join"/)
  assert.match(remoto, /placeholder="Código de sala"/)
  assert.match(remoto, /roomFromQr\(code\.trim\(\)\.toLowerCase\(\)\)/)
})

test('el escáner del QR deja acercar la cámara', () => {
  assert.match(remoto, /className="camera-zoom"/)
  assert.match(remoto, /const changeZoom = \(value: number\) =>/)
  assert.match(remoto, /zoomRef\.current = value/)
})

test('fuera Play, Pausa y Elegir: no funcionaban en todas las apps', () => {
  assert.doesNotMatch(remoto, /onClick=\{\(\) => media\('play'\)\}/)
  assert.doesNotMatch(remoto, /action--ok/)
  assert.doesNotMatch(remoto, />\s*Elegir\s*</)
  // El touchpad ya selecciona: el toque manda el clic donde está el puntero y
  // la tele elige el mundo con el foco si el dedo no se movió.
  assert.match(remoto, /setLast\('clic'\)[\s\S]{0,220}send\(\{ k: 'click' \}\)/)
})

test('el giro y la velocidad de giro no suman el doble', () => {
  // Algunos Android mandan las dos fuentes: solo una mueve el puntero.
  assert.match(remoto, /if \(gyro\.current\.origen === 'ritmo'\) return/)
  assert.match(remoto, /if \(gyro\.current\.origen === 'giro'\) return/)
  // Y el recorte de una sesión anterior no se suma al zoom de la cámara.
  assert.match(remoto, /const inicial = Math.min\(max, 1\)[\s\S]{0,200}zoomRef\.current = 1/)
})

test('el escáner arranca a 1× y no pierde códigos descentrados', () => {
  // Con el recorte de 2× el QR descentrado se salía del leído.
  assert.match(remoto, /const \[zoom, setZoom\] = useState\(1\)/)
  assert.match(remoto, /const zoomRef = useRef\(1\)/)
  assert.match(remoto, /const inicial = Math.min\(max, 1\)/)
})
