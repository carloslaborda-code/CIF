import { afterNextRender, DestroyRef, ElementRef, inject, Signal, signal } from '@angular/core';

/** Ancho mínimo del dibujo (en unidades del viewBox): por debajo, el dibujo se encoge entero. */
const ANCHO_MINIMO = 640;
/** Píxeles de pantalla por unidad del dibujo: así los textos se ven siempre del mismo tamaño. */
const PIXELES_POR_UNIDAD = 1.4;

/**
 * Ancho del dibujo de un gráfico (en unidades del viewBox), para que ocupe todo
 * el sitio que tiene sin que crezcan los textos: se mide el elemento del
 * componente y se vuelve a medir cada vez que cambia de tamaño.
 *
 * Se llama al crear el componente (en la declaración de un campo).
 */
export function anchoDelDibujo(): Signal<number> {
  const elemento: HTMLElement = inject(ElementRef).nativeElement;
  const destruir = inject(DestroyRef);
  const ancho = signal(ANCHO_MINIMO);

  afterNextRender(() => {
    const observador = new ResizeObserver(([entrada]) => {
      const unidades = Math.round(entrada.contentRect.width / PIXELES_POR_UNIDAD);
      ancho.set(Math.max(ANCHO_MINIMO, unidades));
    });
    observador.observe(elemento);
    destruir.onDestroy(() => observador.disconnect());
  });

  return ancho.asReadonly();
}
