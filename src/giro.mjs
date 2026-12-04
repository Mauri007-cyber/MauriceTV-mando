/*
 * El giro del móvil mueve el puntero en el sentido de la mano: girar el móvil
 * a la derecha lleva el puntero a la derecha y subirlo, arriba. El giroscopio y
 * la velocidad de giro (Android) mueven el puntero igual.
 *
 * En alguna tele el sensor va al revés (subir el móvil bajaba el puntero), así
 * que el mando tiene el interruptor «Al revés»: cambia el signo aquí y se queda
 * guardado en el móvil, sin tocar el código.
 *
 * Va en .mjs para poder probarlo sin navegador.
 */

/**
 * Píxeles de puntero que pide un cambio de orientación. Firmado: subir el móvil
 * mueve el puntero arriba y girarlo a la derecha, a la derecha; con `invertir`
 * va al revés, para la tele en la que el sensor va al contrario.
 */
export function giroAPuntero(anterior, siguiente, ganancia, invertir = false) {
  const signo = invertir ? -1 : 1
  return {
    dx: signo * (siguiente.gamma - anterior.gamma) * ganancia,
    dy: signo * (siguiente.beta - anterior.beta) * ganancia,
  }
}

/** Píxeles de puntero que pide una velocidad de giro (grados por segundo). */
export function ritmoAPuntero(giro, ganancia, invertir = false) {
  const signo = invertir ? -1 : 1
  return {
    dx: signo * (giro.gamma ?? 0) * ganancia,
    dy: signo * (giro.beta ?? 0) * ganancia,
  }
}
