/**
 * Histograma de scores, como indicó el tutor: barras de 0,01 que van del score
 * mínimo al máximo (no de 0 a 1, porque los scores del IF suelen quedarse entre
 * 0,35 y 0,80 y casi todas las barras saldrían vacías).
 *
 * Los bordes caen en múltiplos del ancho (0,42–0,43, 0,43–0,44…) y cada barra
 * incluye su borde de la izquierda y no el de la derecha: 0,43 cuenta en
 * 0,43–0,44.
 */

/** Ancho de cada barra que indicó el tutor. */
export const ANCHO_BARRA = 0.01;

export interface BarraHistograma {
  /** Borde izquierdo (incluido). */
  desde: number;
  /** Borde derecho (no incluido, salvo en la última barra). */
  hasta: number;
  /** Cuántos scores caen en la barra. */
  cuenta: number;
  /** Cuántos de ellos son anomalía (score > umbral). */
  anomalias: number;
}

/**
 * Cuenta los scores en barras de `ancho` entre el mínimo y el máximo.
 * Sin scores, devuelve una lista vacía.
 */
export function histograma(
  scores: number[],
  umbral: number,
  ancho = ANCHO_BARRA,
): BarraHistograma[] {
  if (scores.length === 0) {
    return [];
  }
  // Número de barra de cada score (en múltiplos del ancho). El 1e-9 evita que
  // 0,43 / 0,01 = 42,99999… acabe en la barra de antes.
  const barraDe = (s: number) => Math.floor(s / ancho + 1e-9);

  let primera = Infinity;
  let ultima = -Infinity;
  for (const s of scores) {
    const b = barraDe(s);
    if (b < primera) primera = b;
    if (b > ultima) ultima = b;
  }

  // El toFixed quita los decimales de más que deja la multiplicación (0.43000000000000005).
  const borde = (b: number) => Number((b * ancho).toFixed(10));
  const barras: BarraHistograma[] = [];
  for (let b = primera; b <= ultima; b++) {
    barras.push({ desde: borde(b), hasta: borde(b + 1), cuenta: 0, anomalias: 0 });
  }
  for (const s of scores) {
    const barra = barras[barraDe(s) - primera];
    barra.cuenta++;
    if (s > umbral) {
      barra.anomalias++;
    }
  }
  return barras;
}
