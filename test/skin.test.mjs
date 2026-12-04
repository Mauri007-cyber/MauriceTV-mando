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
