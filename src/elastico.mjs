/*
 * El estiramiento del borde, como el de las Dynamic Island: si se intenta
 * desplazar hacia un lado donde no hay nada, el contenido se estira un poco con
 * resistencia y vuelve solo al soltar.
 *
 * La cuenta va aparte, en .mjs, para poder probarla sin navegador.
 */

// Lo máximo que se estira, en píxeles de tele.
export const TOPE = 72
// Sin gestos durante esto, vuelve a su sitio.
const SOLTAR_MS = 140
const VUELTA_MS = 520

/**
 * Resistencia del estiramiento: cada píxel de más vale cada vez menos, con un
 * tope. Firmado: a la derecha o abajo positivo, a la izquierda o arriba
 * negativo. Sin desplazamiento no hay estiramiento.
 */
export function estirar(exceso, tope = TOPE) {
  if (!exceso || !tope) return 0
  const x = Math.abs(exceso)
  const recorrido = tope * (1 - Math.exp(-x / (tope * 1.4)))
  return exceso < 0 ? -recorrido : recorrido
}

/**
 * Ata el estiramiento a un elemento: la rueda o el trackpad lo empujan y al
 * soltar vuelve solo, con una vuelta suave en vez de un salto.
 */
export function atarElastico(elemento) {
  let brutoX = 0
  let brutoY = 0
  let soltar = 0

  const pintar = (x, y) => {
    elemento.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(1.004)`
  }

  const volver = () => {
    brutoX = 0
    brutoY = 0
    elemento.style.transition = `transform ${VUELTA_MS}ms cubic-bezier(.2, .9, .25, 1.08)`
    elemento.style.transform = ''
    window.setTimeout(() => {
      elemento.style.transition = ''
    }, VUELTA_MS)
  }

  const empujar = (evento) => {
    const puedeX = elemento.scrollWidth > elemento.clientWidth + 1
    const puedeY = elemento.scrollHeight > elemento.clientHeight + 1
    const enBordeX =
      elemento.scrollLeft <= 0 ||
      elemento.scrollLeft >= elemento.scrollWidth - elemento.clientWidth - 1
    const enBordeY =
      elemento.scrollTop <= 0 ||
      elemento.scrollTop >= elemento.scrollHeight - elemento.clientHeight - 1
    // Solo estira hacia donde no hay más que recorrer.
    const dx = puedeX && !enBordeX ? 0 : evento.deltaX
    const dy = puedeY && !enBordeY ? 0 : evento.deltaY
    if (!dx && !dy) return
    elemento.style.transition = ''
    brutoX = Math.max(-1600, Math.min(1600, brutoX + dx))
    brutoY = Math.max(-1600, Math.min(1600, brutoY + dy))
    pintar(estirar(brutoX), estirar(brutoY))
    window.clearTimeout(soltar)
    soltar = window.setTimeout(volver, SOLTAR_MS)
  }

  elemento.addEventListener('wheel', empujar, { passive: true })
  return () => {
    elemento.removeEventListener('wheel', empujar)
    window.clearTimeout(soltar)
    elemento.style.transition = ''
    elemento.style.transform = ''
  }
}
