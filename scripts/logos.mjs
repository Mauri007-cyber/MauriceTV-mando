/*
 * Los logos de los mundos, generados a partir de public/logos.
 *
 * El recorte no es capricho: Prime Video trae la marca en una franja de 7,369 de
 * alto dentro de un viewBox de 24, y Disney+ ocupa 564 de 565. Dentro de un
 * cuadro, sin recortar, se quedan en un tercio y no se leen (era el fallo del
 * artefacto, que los cambió por una palabra).
 *
 * Los números salen de medir una vez la caja real de los trazados
 * (svg-path-bbox); aquí solo se aplican, así el build no necesita dependencias.
 * Se ejecuta solo en `predev` y `prebuild`: el resultado no se versiona.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const CAJAS = {
  netflix: '5.398 0.000 13.204 24.000',
  primevideo: '0.000 8.316 24.000 7.369',
  disneyplus: '0.465 0.300 1040.435 564.421',
  max: '-0.000 0.000 24.000 24.000',
  appletv: '0.000 6.124 24.000 11.752',
  youtube: '0.000 3.545 24.000 16.910',
  twitch: '1.714 0.000 20.572 24.000',
  spotify: '0.000 0.000 24.000 24.000',
}

const origen = new URL('../public/logos/', import.meta.url)
const destino = new URL('../public/logos/mundos/', import.meta.url)
mkdirSync(destino, { recursive: true })

for (const [id, caja] of Object.entries(CAJAS)) {
  const svg = readFileSync(new URL(`${id}.svg`, origen), 'utf8')
  const recortado = svg.replace(/viewBox="[^"]*"/, `viewBox="${caja}"`)
  if (recortado === svg) throw new Error(`${id}: el SVG no tiene viewBox`)
  writeFileSync(new URL(`${id}.svg`, destino), recortado)
}
console.log(`logos de los mundos: ${Object.keys(CAJAS).length} recortados`)
