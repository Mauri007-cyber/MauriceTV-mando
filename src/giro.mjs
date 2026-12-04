/*
 * El giro del móvil mueve el puntero en el sentido de la mano: girar el móvil
 * a la derecha lleva el puntero a la derecha y subirlo, arriba. Antes se
 * invertía el signo aquí y en la mano se notaba al revés (subir el móvil
 * bajaba el puntero), así que ahora va sin negar en un solo sitio, y el
 * giroscopio y la velocidad de giro (Android) mueven el puntero igual.
 *
 * Va en .mjs para poder probarlo sin navegador.
 */

/**
 * Píxeles de puntero que pide un cambio de orientación. Firmado: subir el móvil
 * mueve el puntero arriba y girarlo a la derecha, a la derecha.
 */
export function giroAPuntero(anterior, siguiente, ganancia) {
  return {
    dx: (siguiente.gamma - anterior.gamma) * ganancia,
    dy: (siguiente.beta - anterior.beta) * ganancia,
  }
}

/** Píxeles de puntero que pide una velocidad de giro (grados por segundo). */
export function ritmoAPuntero(giro, ganancia) {
  return {
    dx: (giro.gamma ?? 0) * ganancia,
    dy: (giro.beta ?? 0) * ganancia,
  }
}
