export function giroAPuntero(
  anterior: { beta: number; gamma: number },
  siguiente: { beta: number; gamma: number },
  ganancia: number,
  invertir?: boolean,
): { dx: number; dy: number }

export function ritmoAPuntero(
  giro: { beta?: number | null; gamma?: number | null },
  ganancia: number,
  invertir?: boolean,
): { dx: number; dy: number }
