/*
 * El giro del móvil mueve el puntero en el sentido de la mano: girar el móvil
 * a la derecha lleva el puntero a la derecha y subirlo, arriba. El giroscopio y
 * la velocidad de giro (Android) mueven el puntero igual.
 *
 * Las dos direcciones no van con el mismo signo. Al revés que antes: subir el
 * móvil cambia beta y el puntero sube con el signo de siempre, pero girarlo a la
 * derecha baja gamma y el puntero va a la derecha con el signo cambiado. Con
 * los dos ejes a la vez (como iba antes, y como iba el interruptor) arriba y
 * abajo salía al revés; con los dos sin cambiar salía al revés a los lados: por
 * eso «Al revés» lo dejaba mal de una manera o de otra.
 *
 * En alguna tele el sensor va entero al contrario, así que el mando tiene el
 * interruptor «Al revés»: cambia el signo de los dos ejes y se queda guardado
 * en el móvil, sin tocar el código.
 *
 * Va en .mjs para poder probarlo sin navegador.
 */

/**
 * Píxeles de puntero que pide un cambio de orientación. Firmado: subir el móvil
 * mueve el puntero arriba (beta, signo de siempre) y girarlo a la derecha mueve
 * el puntero a la derecha (gamma, signo cambiado); con `invertir` va al revés,
 * para la tele en la que el sensor va al contrario.
 */
export function giroAPuntero(anterior, siguiente, ganancia, invertir = false) {
  const signo = invertir ? -1 : 1
  return {
    dx: -signo * (siguiente.gamma - anterior.gamma) * ganancia,
    dy: signo * (siguiente.beta - anterior.beta) * ganancia,
  }
}

/** Píxeles de puntero que pide una velocidad de giro (grados por segundo). */
export function ritmoAPuntero(giro, ganancia, invertir = false) {
  const signo = invertir ? -1 : 1
  return {
    dx: -signo * (giro.gamma ?? 0) * ganancia,
    dy: signo * (giro.beta ?? 0) * ganancia,
  }
}
