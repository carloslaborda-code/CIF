/**
 * Guardar un Isolation Forest ya entrenado y volver a cargarlo, para puntuar
 * datos nuevos sin reconstruir los árboles (lo pidió el tutor: entrenar con
 * enero, que se da por bueno, y analizar febrero con esos mismos árboles).
 *
 * La librería de Emilia no se toca (D1): el bosque guarda sus árboles en campos
 * públicos (treeEnsemble y, en cada árbol, rootNode), así que se leen y se
 * vuelven a montar desde aquí.
 *
 * Lo que se guarda es un objeto normal (no un texto) para poder meterlo dentro
 * del JSON de configuración. Los números se guardan con todas sus cifras:
 * JSON.stringify y JSON.parse los dejan exactamente igual, y el bosque cargado
 * da los mismos scores que el original.
 */
import { iForest } from '../lib/isolation-forest';
import { iTree } from '../lib/isolation-forest/iTree/iTree';
import type { iTreeNode } from '../lib/isolation-forest/types/iTreeNode';

/** Versión del formato, por si algún día cambia. */
export const VERSION_BOSQUE = 1;

/** Un bosque guardado. */
export interface BosqueGuardado {
  version: number;
  numArboles: number;
  /**
   * Filas de la muestra de cada árbol con las que se entrenó. El score se
   * normaliza con este número, así que tiene que ser el mismo al cargarlo.
   */
  tamanoMuestra: number;
  /** Altura máxima de los árboles (la calcula la librería a partir de la muestra). */
  alturaMaxima: number;
  /** El nodo raíz de cada árbol, tal como lo guarda la librería. */
  arboles: iTreeNode[];
}

/** Pasa un bosque entrenado a un objeto que se puede guardar en JSON. */
export function guardarBosque(bosque: iForest): BosqueGuardado {
  if (bosque.treeEnsemble.length === 0) {
    throw new Error('El bosque no está entrenado: no tiene árboles que guardar.');
  }
  return {
    version: VERSION_BOSQUE,
    numArboles: bosque.numTrees,
    tamanoMuestra: bosque.subSamplingSize,
    alturaMaxima: bosque.heightLimit,
    arboles: bosque.treeEnsemble.map((arbol) => {
      if (!arbol.rootNode) {
        throw new Error('El bosque tiene un árbol sin entrenar.');
      }
      return arbol.rootNode;
    }),
  };
}

/**
 * Vuelve a montar un bosque guardado, listo para puntuar con calculateScores.
 * Comprueba que lo que llega tiene la forma de un bosque (puede venir de un
 * fichero que alguien ha tocado a mano) y, si no, lanza un error que lo dice.
 */
export function cargarBosque(datos: unknown): iForest {
  const g = datos as Partial<BosqueGuardado> | null;
  if (typeof g !== 'object' || g === null) {
    throw new Error('El modelo no es válido: falta el bosque.');
  }
  if (g.version !== VERSION_BOSQUE) {
    throw new Error(`El modelo no es válido: versión ${String(g.version)} desconocida.`);
  }
  if (!esEnteroPositivo(g.tamanoMuestra) || !esEnteroPositivo(g.alturaMaxima)) {
    throw new Error('El modelo no es válido: falta el tamaño de muestra o la altura de los árboles.');
  }
  if (!Array.isArray(g.arboles) || g.arboles.length === 0) {
    throw new Error('El modelo no es válido: no tiene árboles.');
  }
  if (g.numArboles !== g.arboles.length) {
    throw new Error(
      `El modelo no es válido: dice que tiene ${String(g.numArboles)} árboles y trae ${g.arboles.length}.`,
    );
  }
  g.arboles.forEach((raiz, i) => {
    if (!esNodoValido(raiz)) {
      throw new Error(`El modelo no es válido: el árbol ${i + 1} está mal formado.`);
    }
  });

  const bosque = new iForest(g.numArboles, g.tamanoMuestra);
  // La altura la recalcula el constructor; se deja la guardada por si no coincide.
  bosque.heightLimit = g.alturaMaxima;
  bosque.treeEnsemble = g.arboles.map((raiz) => {
    const arbol = new iTree(g.alturaMaxima!);
    arbol.rootNode = raiz;
    return arbol;
  });
  return bosque;
}

/**
 * Mayor número de columna que usa algún árbol para cortar (-1 si ninguno corta).
 * Sirve para comprobar que los datos nuevos tienen al menos esas columnas.
 */
export function columnaMaximaUsada(bosque: BosqueGuardado): number {
  let maxima = -1;
  const recorrer = (nodo: iTreeNode): void => {
    if (nodo.type === 'internal') {
      maxima = Math.max(maxima, nodo.splitAttribute);
      recorrer(nodo.leftChild);
      recorrer(nodo.rightChild);
    }
  };
  bosque.arboles.forEach(recorrer);
  return maxima;
}

function esEnteroPositivo(x: unknown): x is number {
  return typeof x === 'number' && Number.isInteger(x) && x > 0;
}

/** Un nodo hoja con su tamaño, o uno interno con su corte y sus dos hijos bien formados. */
function esNodoValido(nodo: unknown): nodo is iTreeNode {
  const n = nodo as Record<string, unknown> | null;
  if (typeof n !== 'object' || n === null) {
    return false;
  }
  if (n['type'] === 'external') {
    return typeof n['size'] === 'number' && Number.isInteger(n['size']) && n['size'] >= 0;
  }
  if (n['type'] === 'internal') {
    return (
      typeof n['splitAttribute'] === 'number' &&
      Number.isInteger(n['splitAttribute']) &&
      n['splitAttribute'] >= 0 &&
      typeof n['splitValue'] === 'number' &&
      Number.isFinite(n['splitValue']) &&
      esNodoValido(n['leftChild']) &&
      esNodoValido(n['rightChild'])
    );
  }
  return false;
}
