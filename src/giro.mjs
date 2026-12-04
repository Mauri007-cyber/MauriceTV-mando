/*
 * El giro del móvil mueve el puntero al revés de como lo cuenta el sensor: en
 * la mano, subir el móvil bajaba el puntero y girarlo a la derecha lo mandaba
 * a la izquierda. El signo se invierte en un solo sitio, y así el giroscopio y
 * la velocidad de giro (Android) mueven el puntero igual.
 *
 * Va en .mjs para poder probarlo sin navegador.
 */

/**
 * Píxeles de puntero que pide un cambio de orientación. Firmado: subir el móvil
 * mueve el puntero arriba y girarlo a la derecha, a la derecha.
 */
export function giroAPuntero(anterior, siguiente, ganancia) {
  return {
    dx: -(siguiente.gamma - anterior.gamma) * ganancia,
    dy: -(siguiente.beta - anterior.beta) * ganancia,
  }
}

/** Píxeles de puntero que pide una velocidad de giro (grados por segundo). */
export function ritmoAPuntero(giro, ganancia) {
  return {
    dx: -(giro.gamma ?? 0) * ganancia,
    dy: -(giro.beta ?? 0) * ganancia,
  }
}
