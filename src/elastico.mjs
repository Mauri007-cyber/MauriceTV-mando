/*
 * El estiramiento del borde, como el de las Dynamic Island de iPhone: si se
 * intenta desplazar hacia un lado donde no hay nada, el contenido se estira
 * desde el borde de enfrente, con resistencia, y vuelve solo al soltar, con un
 * muelle que no rebota.
 *
 * La curva es la del UIScrollView de Apple: f(x) = x·T·C / (T + C·x), con C =
 * 0,55: al principio estira casi recta (el 55 % del empujón), se frena suave y
 * nunca pasa del tope. El desplazamiento se sigue con signo, así que volver
 * sobre lo andado deshace el estiramiento al momento; antes se acumulaba hacia
 * un solo lado y al dar la vuelta el borde parecía muerto.
 *
 * La cuenta va aparte, en .mjs, para poder probarla sin navegador.
 */

// Lo máximo que se estira, en píxeles de tele.
export const TOPE = 72
// La constante de Apple: el primer empujón mueve el 55 %.
const C = 0.55
// Cuánto se puede arrastrar contando; más que esto no hace falta.
const MAXIMO = 6000
// Sin gestos durante esto, vuelve a su sitio.
const SOLTAR_MS = 120
const VUELTA_MS = 420

/**
 * Resistencia del estiramiento, con la curva de Apple. Firmado: a la derecha o
 * abajo positivo, a la izquierda o arriba negativo. Sin desplazamiento no hay
 * estiramiento.
 */
export function estirar(exceso, tope = TOPE) {
  if (!exceso || !tope) return 0
  const x = Math.min(Math.abs(exceso), MAXIMO)
  const recorrido = (x * tope * C) / (tope + C * x)
  return exceso < 0 ? -recorrido : recorrido
}

/**
 * Ata el estiramiento a un elemento: la rueda o el trackpad lo empujan y al
 * soltar vuelve solo. Se estira desde el borde de enfrente al empujón (el borde
 * del gesto se queda quieto) y el contenido no se desplaza: así no aparece un
 * hueco negro en el lado contrario, como en la Dynamic Island.
 */
export function atarElastico(elemento) {
  let brutoX = 0
  let brutoY = 0
  let soltar = 0

  const aplicar = (x, y) => {
    const ancho = Math.max(1, elemento.clientWidth)
    const alto = Math.max(1, elemento.clientHeight)
    const sx = 1 + Math.abs(x) / ancho
    const sy = 1 + Math.abs(y) / alto
    elemento.style.transformOrigin = `${x < 0 ? 'right' : 'left'} ${y < 0 ? 'bottom' : 'top'}`
    elemento.style.transform = `scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`
  }

  const volver = () => {
    brutoX = 0
    brutoY = 0
    elemento.style.transition = `transform ${VUELTA_MS}ms cubic-bezier(.22, 1, .36, 1)`
    elemento.style.transform = ''
    setTimeout(() => {
      elemento.style.transition = ''
      elemento.style.transformOrigin = ''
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
    // Con signo: volver sobre lo andado deshace el estiramiento al momento.
    brutoX = Math.max(-MAXIMO, Math.min(MAXIMO, brutoX + dx))
    brutoY = Math.max(-MAXIMO, Math.min(MAXIMO, brutoY + dy))
    aplicar(estirar(brutoX), estirar(brutoY))
    clearTimeout(soltar)
    soltar = setTimeout(volver, SOLTAR_MS)
  }

  elemento.addEventListener('wheel', empujar, { passive: true })
  return () => {
    elemento.removeEventListener('wheel', empujar)
    clearTimeout(soltar)
    elemento.style.transition = ''
    elemento.style.transform = ''
    elemento.style.transformOrigin = ''
  }
}
