/**
 * Contextual Isolation Forest (explicabilidad por contexto del artículo).
 *
 *   1. IF sobre la tabla completa: score global de cada fila (AD = las que pasan el umbral).
 *   2. IF por separado sobre cada partición de cada contexto (solo sus columnas).
 *   3. Para cada fila, con los scores de las particiones:
 *        - valor en la partición = su score si pasa el umbral; si no, en blanco (null).
 *          Un score nunca vale 0 (ni 1): poner 0 donde no es anomalía confundía.
 *        - RI = particiones donde es anomalía / total de particiones          (Ec. 1)
 *        - II = media de los scores de las particiones donde es anomalía (se divide
 *          entre esas particiones, no entre el total). Si no es anomalía en ninguna
 *          partición, en blanco (null). Nunca vale 0.
 *      RI e II se calculan para todos los registros, sean o no anomalía global: un
 *      registro que no lo es puede serlo en alguna partición.
 *
 * Ejemplo del tutor (score global 0,65, umbral 0,70, 10 particiones):
 *   anomalía en 3 particiones, con 0,72, 0,75 y 0,91
 *   => RI = 3/10 = 0,30 · II = (0,72 + 0,75 + 0,91) / 3 = 0,79
 *
 * Todo sale de una única semilla: el IF global usa la semilla y la partición
 * k-ésima usa semilla + k (ver derivarSemilla).
 *
 * Entrenar y puntuar van por separado (lo pidió el tutor): entrenarCif construye
 * todos los bosques con unos datos que se dan por buenos y devuelve un ModeloCif
 * que se puede guardar; puntuarCif aplica ese modelo a otros datos sin
 * reconstruir los árboles. ejecutarCif hace las dos cosas seguidas.
 */
import * as Papa from 'papaparse';

import {
  elegirSemilla,
  entrenarConSemilla,
  ParametrosIsolationForest,
  tablaAPuntos,
} from './aplicar-isolation-forest';
import type { Contexto } from './contextos';
import { CortesCif, esAnomaliaCif } from './cortes';
import { BosqueGuardado, cargarBosque, columnaMaximaUsada, guardarBosque } from './modelo';
import type { TablaPivotada } from './pivotar';
import { derivarSemilla } from './semilla';

/** Resumen de una partición después de ejecutar su IF. */
export interface ResultadoParticion {
  contexto: string;
  particion: string;
  peso: number;
  /** Columnas de la partición (incluidas las constantes). */
  numColumnas: number;
  /** Columnas constantes de la partición que no se le han pasado al bosque. */
  ignoradas: string[];
  semilla: number;
  numAnomalias: number;
  /** Score medio de las anomalías de la partición (las que pasan el umbral). null si no hay. */
  scoreMedio: number | null;
  scoreMaximo: number;
}

/** Una fila de la tabla CIF. */
export interface FilaCif {
  /** Número de fila en la tabla analizada (empieza en 1), como el ID de la Tabla 5. */
  id: number;
  /**
   * Número de registro: la fila de datos del CSV, desde 1. Con un rango de
   * registros conserva la numeración original (no empieza en 1). Es lo que se
   * enseña: el tutor identifica cada registro por este número.
   */
  registro: number;
  /** Fecha de la fila; sin columna de fecha, el número de registro como texto. */
  timestamp: string;
  /** Score del IF global. */
  score: number;
  anomalia: boolean;
  ri: number;
  /** null si no es anomalía en ninguna partición. */
  ii: number | null;
  /** Valor en cada partición (su score si pasa el umbral; si no, null), en el orden de `particiones`. */
  valores: (number | null)[];
  /** Score de cada partición sin aplicar el umbral (para calcular los valores). */
  brutos: number[];
}

export interface ResultadoCif {
  /** Semilla principal con la que se ha ejecutado todo. */
  semilla: number;
  numArboles: number;
  umbral: number;
  /** Filas que entran en la muestra de cada árbol (puede ser menor que el pedido). */
  tamanoMuestra: number;
  /** Si se han quitado las columnas constantes antes de cada bosque. */
  quitarConstantes: boolean;
  /**
   * Columnas que valen lo mismo en todas las filas de entrenamiento (se quiten o
   * no). Se deciden con el entrenamiento y en lo analizado se quitan las mismas.
   */
  columnasConstantes: string[];
  /**
   * Registros con los que se han construido los árboles, si son otros que los
   * analizados (rango de ejecución). null si se entrena y se analiza lo mismo.
   */
  entrenamiento: { desde: number; hasta: number } | null;
  /** Copia de los contextos usados, para que no cambie si luego se editan. */
  contextos: Contexto[];
  /** Una por partición, en orden: contexto 1 (sus particiones), contexto 2... */
  particiones: ResultadoParticion[];
  /** Una por fila de la tabla analizada, en el mismo orden que la tabla. */
  filas: FilaCif[];
  /** true si la tabla no tenía fecha (el timestamp es el número de registro). */
  sinFecha: boolean;
  numAnomalias: number;
  celdasNoNumericas: number;
}

/** Una fila es anomalía si su score es mayor (estrictamente) que el umbral, como en el artículo. */
export function esAnomalia(score: number, umbral: number): boolean {
  return score > umbral;
}

/** Valor de una fila en una partición: su score si es anomalía; si no, null (en blanco). */
export function valorEnParticion(score: number, umbral: number): number | null {
  return esAnomalia(score, umbral) ? score : null;
}

/**
 * RI e II de una fila a partir de sus valores en todas las particiones (ya con
 * el umbral aplicado: null donde no es anomalía).
 *   RI = particiones donde es anomalía / total de particiones   (Ec. 1)
 *   II = media de los scores de las particiones donde es anomalía; null si no
 *        hay ninguna.
 */
export function indicadores(valores: (number | null)[]): { ri: number; ii: number | null } {
  const enAnomalia = valores.filter((v): v is number => v !== null);
  return {
    ri: valores.length === 0 ? 0 : enAnomalia.length / valores.length,
    ii:
      enAnomalia.length > 0
        ? enAnomalia.reduce((suma, v) => suma + v, 0) / enAnomalia.length
        : null,
  };
}

/** Posiciones de las columnas que valen lo mismo en todas las filas. */
export function columnasConstantes(puntos: number[][]): Set<number> {
  const constantes = new Set<number>();
  if (puntos.length === 0) {
    return constantes;
  }
  for (let c = 0; c < puntos[0].length; c++) {
    const primero = puntos[0][c];
    if (puntos.every((p) => p[c] === primero)) {
      constantes.add(c);
    }
  }
  return constantes;
}

/**
 * Columnas (posiciones) que se le pasan al bosque: todas, o todas menos las
 * constantes si se ha elegido quitarlas. Si al quitarlas no quedara ninguna,
 * se dejan todas: no hay nada que distinguir y el bosque da 0.5 a todas las filas.
 */
export function columnasParaElBosque(
  indices: number[],
  constantes: Set<number>,
  quitar: boolean,
): number[] {
  if (!quitar) {
    return indices;
  }
  const quedan = indices.filter((i) => !constantes.has(i));
  return quedan.length > 0 ? quedan : indices;
}

/** Versión del formato del modelo, por si algún día cambia. */
export const VERSION_MODELO = 1;

/** Un bosque del modelo: el global o el de una partición, con lo necesario para puntuar. */
export interface BosqueDelModelo {
  /**
   * Columnas (ids) que recibe el bosque, en el orden de la tabla de
   * entrenamiento: el árbol corta por posición dentro de esta lista.
   */
  columnas: string[];
  /** Semilla con la que se entrenó. */
  semilla: number;
  bosque: BosqueGuardado;
}

/** Un bosque de partición, con su contexto y sus columnas. */
export interface ParticionDelModelo extends BosqueDelModelo {
  contexto: string;
  particion: string;
  peso: number;
  /** Columnas de la partición (incluidas las constantes). */
  numColumnas: number;
  /** Columnas constantes de la partición que no se le pasaron al bosque. */
  ignoradas: string[];
}

/**
 * El CIF entrenado: todos los bosques (el global y uno por partición) y lo que
 * hace falta para puntuar otros datos sin reconstruirlos. Son datos normales,
 * para poder guardarlo en el JSON de configuración.
 */
export interface ModeloCif {
  version: number;
  /** Columnas de la tabla de entrenamiento, en orden. Los datos nuevos tienen que traerlas todas. */
  columnas: string[];
  /** Semilla principal del entrenamiento. */
  semilla: number;
  numArboles: number;
  umbral: number;
  /** Filas de la muestra de cada árbol (puede ser menor que la pedida). */
  tamanoMuestra: number;
  quitarConstantes: boolean;
  /** Columnas que valían lo mismo en todo el entrenamiento (se quiten o no). */
  columnasConstantes: string[];
  /** Registros con los que se entrenó. */
  entrenamiento: { desde: number; hasta: number };
  /** Celdas vacías o con texto del entrenamiento (se trataron como 0). */
  celdasNoNumericas: number;
  /** Copia de los contextos usados. */
  contextos: Contexto[];
  global: BosqueDelModelo;
  /** Una por partición, en orden: contexto 1 (sus particiones), contexto 2... */
  particiones: ParticionDelModelo[];
}

/**
 * Entrena el CIF: el IF global y el de cada partición, con la tabla de
 * entrenamiento (datos que se dan por buenos). No puntúa nada.
 *
 * Columnas constantes: el IF de Emilia, si al azar elige para cortar una columna
 * que vale lo mismo en todo el nodo, deja de dividir esa rama. Con muchas columnas
 * así, todos los scores se acercan a 0.5 (también los de las anomalías) y no pasan
 * el umbral. Por eso hay la opción de no pasárselas: no aportan información y su
 * código no se toca. Ver pruebas/comparar-motores.ts, escenario 3. Se deciden con
 * el entrenamiento, y al puntuar otros datos se quitan las mismas.
 */
export function entrenarCif(
  tabla: TablaPivotada,
  p: ParametrosIsolationForest,
  contextos: Contexto[],
): ModeloCif {
  if (tabla.filas.length < 2) {
    throw new Error('Hacen falta al menos 2 filas para el Isolation Forest.');
  }
  const { puntos, celdasNoNumericas } = tablaAPuntos(tabla);
  const semilla = elegirSemilla(p);
  const constantes = columnasConstantes(puntos);
  /** Entrena un bosque con las columnas indicadas (posiciones en la tabla, ya ordenadas). */
  const entrenar = (indices: number[], semillaBosque: number): BosqueDelModelo => ({
    columnas: indices.map((i) => tabla.ids[i]),
    semilla: semillaBosque,
    bosque: guardarBosque(
      entrenarConSemilla(
        puntos.map((punto) => indices.map((i) => punto[i])),
        p,
        semillaBosque,
      ),
    ),
  });

  // 1. IF global
  const todas = tabla.ids.map((_, i) => i);
  const global = entrenar(columnasParaElBosque(todas, constantes, p.quitarConstantes), semilla);

  // 2. IF por partición
  const posicion = new Map(tabla.ids.map((id, i) => [id, i]));
  const particiones: ParticionDelModelo[] = [];
  let k = 0;
  for (const contexto of contextos) {
    for (const particion of contexto.particiones) {
      k++;
      // Las columnas se cogen en el orden de la tabla y no en el que se marcaron,
      // porque el bosque elige columnas por posición y si no, con la misma
      // semilla podría salir otro resultado.
      const indices = particion.columnas.map((c) => posicion.get(c)!).sort((a, b) => a - b);
      const usadas = columnasParaElBosque(indices, constantes, p.quitarConstantes);
      particiones.push({
        contexto: contexto.nombre,
        particion: particion.nombre,
        peso: particion.peso,
        numColumnas: indices.length,
        ignoradas: indices.filter((i) => !usadas.includes(i)).map((i) => tabla.ids[i]),
        ...entrenar(usadas, derivarSemilla(semilla, k)),
      });
    }
  }

  const desde = tabla.primerRegistro ?? 1;
  return {
    version: VERSION_MODELO,
    columnas: [...tabla.ids],
    semilla,
    numArboles: p.numArboles,
    umbral: p.umbral,
    tamanoMuestra: Math.min(p.tamanoMuestra, puntos.length),
    quitarConstantes: p.quitarConstantes,
    columnasConstantes: [...constantes].map((i) => tabla.ids[i]),
    entrenamiento: { desde, hasta: desde + tabla.filas.length - 1 },
    celdasNoNumericas,
    // structuredClone hace una copia profunda (también de las listas de columnas).
    contextos: structuredClone(contextos),
    global,
    particiones,
  };
}

/**
 * Puntúa una tabla con un CIF ya entrenado, sin reconstruir los árboles, y
 * calcula RI e II de cada fila. Puntuar no usa el azar: el mismo modelo y la
 * misma tabla dan siempre lo mismo.
 *
 * Las columnas se buscan por nombre, así que la tabla puede traerlas en otro
 * orden o tener columnas de más (no se usan). Si le falta alguna con la que se
 * entrenó, error.
 */
export function puntuarCif(modelo: ModeloCif, tabla: TablaPivotada): ResultadoCif {
  if (tabla.filas.length === 0) {
    throw new Error('No hay ningún registro que analizar.');
  }
  const posicion = new Map(tabla.ids.map((id, i) => [id, i]));
  const faltan = modelo.columnas.filter((c) => !posicion.has(c));
  if (faltan.length > 0) {
    const cuantas = faltan.length === 1 ? 'falta una columna' : `faltan ${faltan.length} columnas`;
    const cuales = faltan.slice(0, 5).join(', ') + (faltan.length > 5 ? '…' : '');
    throw new Error(`A los datos que se analizan les ${cuantas} del entrenamiento: ${cuales}.`);
  }
  const { puntos, celdasNoNumericas } = tablaAPuntos(tabla);
  const umbral = modelo.umbral;
  /** Scores de cada fila con un bosque del modelo (con sus columnas, en su orden). */
  const puntuar = (b: BosqueDelModelo): number[] => {
    const indices = b.columnas.map((c) => posicion.get(c)!);
    return cargarBosque(b.bosque).calculateScores(
      puntos.map((punto) => indices.map((i) => punto[i])),
    );
  };

  // 1. IF global
  const scores = puntuar(modelo.global);

  // 2. IF por partición. `scoresParticion[k][i]` es el score de la fila i en la partición k.
  const scoresParticion: number[][] = [];
  const particiones: ResultadoParticion[] = modelo.particiones.map((m) => {
    const scoresDeEsta = puntuar(m);
    scoresParticion.push(scoresDeEsta);
    // El score medio, solo de las anomalías de la partición (no de todos los registros).
    let numAnomalias = 0;
    let sumaAnomalias = 0;
    let maximo = -Infinity;
    for (const s of scoresDeEsta) {
      if (esAnomalia(s, umbral)) {
        numAnomalias++;
        sumaAnomalias += s;
      }
      maximo = Math.max(maximo, s);
    }
    return {
      contexto: m.contexto,
      particion: m.particion,
      peso: m.peso,
      numColumnas: m.numColumnas,
      ignoradas: m.ignoradas,
      semilla: m.semilla,
      numAnomalias,
      scoreMedio: numAnomalias > 0 ? sumaAnomalias / numAnomalias : null,
      scoreMaximo: maximo,
    };
  });

  // 3. RI e II de cada fila
  const filas: FilaCif[] = tabla.filas.map((fila, i) => {
    const brutos = scoresParticion.map((s) => s[i]);
    const valores = brutos.map((s) => valorEnParticion(s, umbral));
    return {
      id: i + 1,
      registro: (tabla.primerRegistro ?? 1) + i,
      timestamp: fila.timestamp,
      score: scores[i],
      anomalia: esAnomalia(scores[i], umbral),
      ...indicadores(valores),
      valores,
      brutos,
    };
  });

  return {
    semilla: modelo.semilla,
    numArboles: modelo.numArboles,
    umbral,
    tamanoMuestra: modelo.tamanoMuestra,
    quitarConstantes: modelo.quitarConstantes,
    columnasConstantes: modelo.columnasConstantes,
    entrenamiento: modelo.entrenamiento,
    contextos: structuredClone(modelo.contextos),
    particiones,
    filas,
    sinFecha: tabla.sinFecha === true,
    numAnomalias: filas.filter((f) => f.anomalia).length,
    celdasNoNumericas,
  };
}

/**
 * Entrena y puntúa de una vez (lo que hace el paso 4).
 *
 * Entrenamiento y ejecución (lo pidió el tutor): los árboles se construyen con
 * `tabla` (el rango de entrenamiento, que se da por bueno) y, si se pasa
 * `tablaEjecucion`, puntúan esa otra tabla (el rango que se analiza) sin
 * reconstruirse. Sin `tablaEjecucion`, se analiza la misma tabla con la que se
 * entrena, y `entrenamiento` queda en null.
 */
export function ejecutarCif(
  tabla: TablaPivotada,
  p: ParametrosIsolationForest,
  contextos: Contexto[],
  tablaEjecucion?: TablaPivotada,
): ResultadoCif {
  return entrenarYPuntuar(tabla, p, contextos, tablaEjecucion).resultado;
}

/** Como ejecutarCif, pero devuelve también el modelo entrenado (para guardarlo). */
export function entrenarYPuntuar(
  tabla: TablaPivotada,
  p: ParametrosIsolationForest,
  contextos: Contexto[],
  tablaEjecucion?: TablaPivotada,
): { modelo: ModeloCif; resultado: ResultadoCif } {
  const modelo = entrenarCif(tabla, p, contextos);
  if (!tablaEjecucion) {
    return { modelo, resultado: { ...puntuarCif(modelo, tabla), entrenamiento: null } };
  }
  const r = puntuarCif(modelo, tablaEjecucion);
  return {
    modelo,
    resultado: { ...r, celdasNoNumericas: r.celdasNoNumericas + modelo.celdasNoNumericas },
  };
}

/**
 * Comprueba un modelo leído de un fichero (puede estar tocado a mano) y lo
 * devuelve. Si algo no cuadra, lanza un error que dice qué es.
 */
export function leerModeloCif(datos: unknown): ModeloCif {
  const m = datos as any;
  const error = (texto: string) => new Error(`El modelo no es válido: ${texto}.`);
  if (typeof m !== 'object' || m === null) {
    throw error('falta');
  }
  if (m.version !== VERSION_MODELO) {
    throw error(`versión ${String(m.version)} desconocida`);
  }
  const esListaDeTextos = (x: unknown): x is string[] =>
    Array.isArray(x) && x.every((v) => typeof v === 'string');
  if (!esListaDeTextos(m.columnas) || m.columnas.length === 0) {
    throw error('faltan las columnas del entrenamiento');
  }
  if (!esListaDeTextos(m.columnasConstantes)) {
    throw error('faltan las columnas constantes');
  }
  const entero = (x: unknown) => typeof x === 'number' && Number.isInteger(x) && x >= 0;
  if (!entero(m.semilla) || !entero(m.numArboles) || !entero(m.tamanoMuestra) || !entero(m.celdasNoNumericas)) {
    throw error('falta la semilla, el número de árboles o la muestra');
  }
  if (typeof m.umbral !== 'number' || !(m.umbral >= 0 && m.umbral <= 1)) {
    throw error('el umbral debe estar entre 0 y 1');
  }
  if (typeof m.quitarConstantes !== 'boolean') {
    throw error('falta quitarConstantes');
  }
  const e = m.entrenamiento;
  if (typeof e !== 'object' || e === null || !entero(e.desde) || !entero(e.hasta) || e.desde > e.hasta) {
    throw error('faltan los registros del entrenamiento');
  }
  if (!Array.isArray(m.contextos) || !Array.isArray(m.particiones)) {
    throw error('faltan los contextos o las particiones');
  }

  const columnas = new Set<string>(m.columnas);
  /** Un bosque: sus columnas son del entrenamiento y el bosque se puede cargar. */
  const comprobarBosque = (b: any, nombre: string): void => {
    if (typeof b !== 'object' || b === null || !esListaDeTextos(b.columnas) || !entero(b.semilla)) {
      throw error(`el bosque ${nombre} está mal formado`);
    }
    const ajena = b.columnas.find((c: string) => !columnas.has(c));
    if (ajena !== undefined) {
      throw error(`el bosque ${nombre} usa la columna "${ajena}", que no es del entrenamiento`);
    }
    try {
      cargarBosque(b.bosque);
    } catch (x) {
      throw error(`bosque ${nombre}: ${x instanceof Error ? x.message : String(x)}`);
    }
    if (columnaMaximaUsada(b.bosque) >= b.columnas.length) {
      throw error(`el bosque ${nombre} corta por una columna que no tiene`);
    }
  };
  comprobarBosque(m.global, 'global');
  m.particiones.forEach((p: any, i: number) => {
    if (typeof p?.contexto !== 'string' || typeof p?.particion !== 'string' || typeof p?.peso !== 'number') {
      throw error(`la partición ${i + 1} está mal formada`);
    }
    if (!entero(p.numColumnas) || !esListaDeTextos(p.ignoradas)) {
      throw error(`la partición ${i + 1} está mal formada`);
    }
    comprobarBosque(p, `de la partición ${p.contexto}/${p.particion}`);
  });
  return m as ModeloCif;
}

/** Nombre de la columna de una partición en el CSV: "Contexto/Partición". */
export function nombreParticion(r: ResultadoParticion): string {
  return `${r.contexto}/${r.particion}`;
}

/**
 * CSV de la tabla CIF con todas las filas (en el orden de la tabla):
 * registro, timestamp (solo si hay fecha: sin fecha sería el mismo número), anomalia
 * (global), anomalia_cif (RI e II por encima de los cortes), score, ii, ri y el valor
 * de cada partición (como en pantalla). II y las particiones donde no es anomalía
 * van en blanco.
 * La semilla va en el nombre del fichero y en el JSON de configuración.
 */
export function cifACsv(r: ResultadoCif, cortes: CortesCif): string {
  const nombres = r.particiones.map(nombreParticion);
  return Papa.unparse({
    fields: [
      'registro',
      ...(r.sinFecha ? [] : ['timestamp']),
      'anomalia',
      'anomalia_cif',
      'score',
      'ii',
      'ri',
      ...nombres,
    ],
    data: r.filas.map((f) => [
      f.registro,
      ...(r.sinFecha ? [] : [f.timestamp]),
      f.anomalia ? 1 : 0,
      esAnomaliaCif(f, cortes) ? 1 : 0,
      f.score,
      f.ii ?? '',
      f.ri,
      ...f.valores.map((v) => v ?? ''),
    ]),
  });
}

/** CSV con el resumen de cada partición (para comparar contextos). */
export function resumenParticionesACsv(r: ResultadoCif): string {
  return Papa.unparse({
    fields: [
      'contexto',
      'particion',
      'peso',
      'columnas',
      'constantes_ignoradas',
      'semilla',
      'anomalias',
      'score_medio',
      'score_maximo',
    ],
    data: r.particiones.map((p) => [
      p.contexto,
      p.particion,
      p.peso,
      p.numColumnas,
      // Los nombres separados por espacios, para que quepan en una celda.
      p.ignoradas.join(' '),
      p.semilla,
      p.numAnomalias,
      p.scoreMedio ?? '',
      p.scoreMaximo,
    ]),
  });
}
