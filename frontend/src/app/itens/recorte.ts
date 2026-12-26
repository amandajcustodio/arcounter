import { Component, ElementRef, inject, input, model } from '@angular/core';
import { Enquadramento } from '../modelos';
import { FotoItem } from './foto-item';

const INICIAL: Enquadramento = { zoom: 1, x: 0, y: 0 };
const MAXIMO = 5;

/** Corta e reposiciona a imagem no quadrado. Guarda só o enquadramento; a imagem original não muda. */
@Component({
  selector: 'app-recorte',
  imports: [FotoItem],
  template: `
    <app-foto-item [foto]="foto()" [nome]="nome()" [enquadramento]="valor()" tabindex="0" role="group"
      aria-label="Enquadramento da imagem. Use as setas para mover." (pointerdown)="iniciar($event)"
      (pointermove)="mover($event)" (pointerup)="ultimo = null" (pointercancel)="ultimo = null"
      (wheel)="$event.preventDefault(); ampliar(atual.zoom - $event.deltaY / 500)" (keydown)="tecla($event)" />
    <div>
      <label for="zoom">Zoom</label>
      <input id="zoom" type="range" min="1" max="5" step="0.05" [value]="atual.zoom" (input)="ampliar(+$any($event.target).value)" />
      <p class="apagado">Arraste a imagem para reposicionar.</p>
      <button type="button" class="link" (click)="preencher()">Preencher o quadrado</button>
      <button type="button" class="link" (click)="valor.set(null)">Mostrar inteira</button>
    </div>
  `,
  styles: `
    :host { display: flex; flex-wrap: wrap; align-items: center; gap: 1rem; }
    app-foto-item { width: 11rem; cursor: grab; touch-action: none; border: 1px solid var(--borda); }
    app-foto-item:active { cursor: grabbing; }
    div { flex: 1 1 12rem; }
    input { min-height: 1.5rem; padding: 0; accent-color: var(--amarelo); }
    button { margin-right: 1rem; }
  `,
})
export class Recorte {
  readonly foto = input.required<string | null>();
  readonly nome = input.required<string>();
  readonly valor = model.required<Enquadramento | null>();
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);
  protected ultimo: { x: number; y: number } | null = null;

  protected get atual() {
    return this.valor() ?? INICIAL;
  }

  protected iniciar(e: PointerEvent) {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    this.ultimo = { x: e.clientX, y: e.clientY };
  }

  protected mover(e: PointerEvent) {
    if (!this.ultimo) return;
    const lado = (e.currentTarget as HTMLElement).clientWidth;
    this.deslocar(((e.clientX - this.ultimo.x) / lado) * 100, ((e.clientY - this.ultimo.y) / lado) * 100);
    this.ultimo = { x: e.clientX, y: e.clientY };
  }

  protected tecla(e: KeyboardEvent) {
    const passos: Record<string, [number, number]> = {
      ArrowLeft: [-2, 0],
      ArrowRight: [2, 0],
      ArrowUp: [0, -2],
      ArrowDown: [0, 2],
    };
    const passo = passos[e.key];
    if (!passo) return;
    e.preventDefault();
    this.deslocar(...passo);
  }

  protected ampliar(zoom: number) {
    const novo = Math.max(1, Math.min(MAXIMO, zoom));
    const { x, y, zoom: antes } = this.atual;
    // Mantém no centro o mesmo ponto da imagem.
    this.definir({ zoom: novo, x: (x * novo) / antes, y: (y * novo) / antes });
  }

  protected preencher() {
    const img = this.elemento.nativeElement.querySelector('img');
    if (!img?.naturalWidth) return;
    const proporcao = img.naturalWidth / img.naturalHeight;
    this.definir({ zoom: Math.min(MAXIMO, Math.max(proporcao, 1 / proporcao)), x: 0, y: 0 });
  }

  private deslocar(dx: number, dy: number) {
    const { zoom, x, y } = this.atual;
    this.definir({ zoom, x: x + dx, y: y + dy });
  }

  private definir({ zoom, x, y }: Enquadramento) {
    // A imagem não pode sair do quadro.
    const limite = zoom * 50;
    const prender = (v: number) => Math.round(Math.max(-limite, Math.min(limite, v)) * 100) / 100;
    this.valor.set({ zoom: Math.round(zoom * 100) / 100, x: prender(x), y: prender(y) });
  }
}
