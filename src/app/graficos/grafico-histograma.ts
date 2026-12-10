import { Component, computed, ElementRef, input, signal, viewChild } from '@angular/core';

import type { BarraHistograma } from '../core/logica/histograma';
import { anchoDelDibujo } from './ancho-dibujo';
import { escalaLineal, marcasBonitas, numero } from './escala';

/**
 * Histograma de scores en SVG, hecho a mano (sin librerías).
 *
 * Cada barra se parte en dos: abajo, en azul, los registros que no son anomalía,
 * y encima, en rojo, los que pasan el umbral. El umbral va marcado con una
 * línea vertical.
 *
 * Accesibilidad: al pasar el ratón, o con las flechas del teclado si tiene el
 * foco, enseña los valores de la barra; y debajo hay una tabla con los mismos
 * datos para quien no pueda ver el dibujo.
 */
@Component({
  selector: 'app-grafico-histograma',
  host: { class: 'block' },
  templateUrl: './grafico-histograma.html',
})
export class GraficoHistograma {
  /** Frase que describe el gráfico (la leen los lectores de pantalla). */
  readonly descripcion = input.required<string>();
  readonly barras = input.required<BarraHistograma[]>();
  readonly umbral = input.required<number>();
  readonly alto = input(300);

  /** Ancho del dibujo: todo el sitio que tiene (ver anchoDelDibujo). */
  protected readonly ANCHO = anchoDelDibujo();
  protected readonly margen = { arriba: 18, derecha: 20, abajo: 44, izquierda: 54 };

  private readonly svg = viewChild.required<ElementRef<SVGSVGElement>>('svg');
  /** Posición de la barra que se está mirando. */
  protected readonly activa = signal<number | null>(null);

  protected readonly numero = numero;
  protected readonly dosDecimales = (v: number) => numero(v, 2);

  /** De dónde a dónde va el eje x: las barras y, si se sale de ellas, el umbral. */
  private readonly dominioX = computed(() => {
    const barras = this.barras();
    const desde = barras[0]?.desde ?? 0;
    const hasta = barras[barras.length - 1]?.hasta ?? 1;
    return { min: Math.min(desde, this.umbral()), max: Math.max(hasta, this.umbral()) };
  });

  protected readonly px = computed(() => {
    const { min, max } = this.dominioX();
    return escalaLineal(min, max, this.margen.izquierda, this.ANCHO() - this.margen.derecha);
  });

  protected readonly marcasX = computed(() => {
    const { min, max } = this.dominioX();
    return marcasBonitas(min, max, 6).filter((m) => m >= min - 1e-9 && m <= max + 1e-9);
  });

  /** Si el umbral cae en la parte derecha del dibujo (su texto se pone a la izquierda). */
  protected readonly umbralALaDerecha = computed(() => this.px()(this.umbral()) > this.ANCHO() * 0.7);

  protected readonly marcasY = computed(() =>
    marcasBonitas(0, Math.max(1, ...this.barras().map((b) => b.cuenta)), 5),
  );

  protected readonly py = computed(() => {
    const marcas = this.marcasY();
    return escalaLineal(
      0,
      marcas[marcas.length - 1],
      this.alto() - this.margen.abajo,
      this.margen.arriba,
    );
  });

  /** Los rectángulos de cada barra, ya en coordenadas del dibujo. */
  protected readonly rectangulos = computed(() => {
    const px = this.px();
    const py = this.py();
    const base = py(0);
    return this.barras().map((b) => {
      const x = px(b.desde);
      // 1 de hueco entre barras para que se distingan, sin dejar ancho negativo.
      const ancho = Math.max(1, px(b.hasta) - x - 1);
      const yTotal = py(b.cuenta);
      const yNormales = py(b.cuenta - b.anomalias);
      return {
        x,
        ancho,
        normales: { y: yNormales, alto: base - yNormales },
        anomalias: { y: yTotal, alto: yNormales - yTotal },
      };
    });
  });

  /** Lo que enseña el recuadro de la barra que se está mirando. */
  protected readonly detalle = computed(() => {
    const i = this.activa();
    const barra = i === null ? undefined : this.barras()[i];
    if (i === null || !barra) {
      return null;
    }
    const posicion = this.px()((barra.desde + barra.hasta) / 2);
    return {
      barra,
      posicion,
      // A partir de la mitad, el recuadro se pone a la izquierda para no salirse.
      aLaIzquierda: posicion > this.ANCHO() * 0.6,
    };
  });

  /** Al mover el ratón: la barra que hay debajo. */
  protected alMover(evento: PointerEvent): void {
    const barras = this.barras();
    if (barras.length === 0) {
      return;
    }
    const caja = this.svg().nativeElement.getBoundingClientRect();
    const xDibujo = ((evento.clientX - caja.left) / caja.width) * this.ANCHO();
    const px = this.px();
    const i = barras.findIndex((b) => xDibujo < px(b.hasta));
    this.activa.set(i === -1 ? barras.length - 1 : i);
  }

  /** Con el teclado: flechas para moverse por las barras, Inicio y Fin para ir a los extremos. */
  protected alPulsar(evento: KeyboardEvent): void {
    const ultima = this.barras().length - 1;
    if (ultima < 0) {
      return;
    }
    const actual = this.activa() ?? -1;
    const destinos: Record<string, number> = {
      ArrowRight: Math.min(ultima, actual + 1),
      ArrowLeft: Math.max(0, actual - 1),
      Home: 0,
      End: ultima,
    };
    if (evento.key in destinos) {
      evento.preventDefault();
      this.activa.set(destinos[evento.key]);
    } else if (evento.key === 'Escape') {
      this.activa.set(null);
    }
  }
}
