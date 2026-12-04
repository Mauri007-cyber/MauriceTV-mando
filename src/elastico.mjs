/*
 * El estiramiento del borde, como el de las Dynamic Island: si se intenta
 * desplazar la pared hacia un lado donde no hay nada, se estira un poco con
 * resistencia y vuelve sola al soltar.
 *
 * La cuenta es la del UIScrollView de Apple: f(x) = x·T·C / (T + C·x), con
 * C = 0,55: al principio estira casi recta (el 55 % del empujón), se frena
 * suave y nunca pasa del tope. El desplazamiento se sigue con signo, así volver
 * sobre lo andado deshace el estiramiento al momento.
 *
 * La ventana que se estira es el panel entero (`.shell`): la de dentro (el
 * `stage`) recorta a sus hijos, así que si se escala ella el contenido sale
 * cortado por sus bordes en vez de estirarse. Y con una lista que se desplaza
 * delante (Ajustes) no se estira nada: el scroll manda.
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
 * Ata el estiramiento a la pared: la rueda o el trackpad la empujan y al soltar
 * vuelve sola. Se estira desde el borde de enfrente al empujón (el borde del
 * gesto se queda quieto) y el contenido no se desplaza: no aparece un hueco en
 * el lado contrario, como en la Dynamic Island.
 */
export function atarElastico(elemento) {
  // La ventana que no recorta: el panel de fuera. Si no la hay, el propio.
  const marco = elemento.closest('.shell') ?? elemento
  let brutoX = 0
  let brutoY = 0
  let soltar = 0
  // La vuelta tiene su propio temporizador: si llega un gesto nuevo antes de
  // que termine, no puede borrarle el origen a mitad del estiramiento.
  let vuelta = 0

  const aplicar = (x, y) => {
    const ancho = Math.max(1, marco.clientWidth)
    const alto = Math.max(1, marco.clientHeight)
    const sx = 1 + Math.abs(x) / ancho
    const sy = 1 + Math.abs(y) / alto
    marco.style.transformOrigin = `${x < 0 ? 'right' : 'left'} ${y < 0 ? 'bottom' : 'top'}`
    marco.style.transform = `scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`
  }

  const volver = () => {
    brutoX = 0
    brutoY = 0
    marco.style.transition = `transform ${VUELTA_MS}ms cubic-bezier(.22, 1, .36, 1)`
    marco.style.transform = ''
    clearTimeout(vuelta)
    vuelta = setTimeout(() => {
      marco.style.transition = ''
      marco.style.transformOrigin = ''
    }, VUELTA_MS)
  }

  const empujar = (evento) => {
    // Solo la pared de inicio se estira: con Ajustes (una lista que se
    // desplaza) delante, el scroll manda y no se toca nada.
    if (!elemento.querySelector('.rejilla')) return
    if (elemento.scrollHeight - elemento.clientHeight > 24) return
    const dx = evento.deltaX
    const dy = evento.deltaY
    if (!dx && !dy) return
    clearTimeout(vuelta)
    marco.style.transition = ''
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
    clearTimeout(vuelta)
    marco.style.transition = ''
    marco.style.transform = ''
    marco.style.transformOrigin = ''
  }
}
