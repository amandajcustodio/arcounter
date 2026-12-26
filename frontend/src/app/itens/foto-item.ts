import { Component, computed, input, linkedSignal } from '@angular/core';
import { Enquadramento } from '../modelos';

/** Imagem do item, sempre quadrada e no enquadramento escolhido, ou a inicial do nome. */
@Component({
  selector: 'app-foto-item',
  template: `
    @if (endereco(); as url) {
      <img [src]="url" [alt]="nome()" loading="lazy" decoding="async" draggable="false"
        [style.transform]="transformacao()" (error)="endereco.set(null)" />
    } @else {
      <span aria-hidden="true">{{ nome().charAt(0) }}</span>
    }
  `,
  styles: `
    :host {
      display: grid;
      flex: none;
      place-items: center;
      aspect-ratio: 1;
      overflow: hidden;
      container-type: inline-size;
      background: var(--fundo);
      border-radius: var(--raio);
      color: var(--apagado);
      font-family: var(--titulo);
      font-weight: 600;
      text-transform: uppercase;
    }
    span { font-size: 45cqw; }
    img {
      width: 100%;
      height: 100%;
      min-height: 0;
      object-fit: contain;
    }
  `,
})
export class FotoItem {
  readonly foto = input.required<string | null>();
  readonly nome = input.required<string>();
  readonly enquadramento = input<Enquadramento | null>(null);

  /** Vira null se a imagem não carregar. */
  protected readonly endereco = linkedSignal(() => this.foto());
  protected readonly transformacao = computed(() => {
    const e = this.enquadramento();
    return e ? `translate(${e.x}%, ${e.y}%) scale(${e.zoom})` : null;
  });
}
