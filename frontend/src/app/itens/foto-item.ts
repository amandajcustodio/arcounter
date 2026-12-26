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
      position: relative;
      display: grid;
      flex: none;
      place-items: center;
      aspect-ratio: 1;
      overflow: hidden;
      container-type: inline-size;
      background: var(--campo);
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
    :host([data-raridade])::after { content: ''; position: absolute; inset: auto 0 0; height: 3px; background: var(--raridade); }
    :host([data-raridade='Common']) { --raridade: #8b929c; }
    :host([data-raridade='Uncommon']) { --raridade: #4fbf6a; }
    :host([data-raridade='Rare']) { --raridade: #3ea6ff; }
    :host([data-raridade='Epic']) { --raridade: #d152c4; }
    :host([data-raridade='Legendary']) { --raridade: #f4c542; }
    :host([data-raridade='Amplified']) { --raridade: #ff7a66; }
  `,
  host: { '[attr.data-raridade]': 'raridade()' },
})
export class FotoItem {
  readonly foto = input.required<string | null>();
  readonly nome = input.required<string>();
  readonly enquadramento = input<Enquadramento | null>(null);

  /** Pinta a borda de baixo com a cor da raridade no jogo. */
  readonly raridade = input<string | null>(null);

  /** Vira null se a imagem não carregar. */
  protected readonly endereco = linkedSignal(() => this.foto());
  protected readonly transformacao = computed(() => {
    const e = this.enquadramento();
    return e ? `translate(${e.x}%, ${e.y}%) scale(${e.zoom})` : null;
  });
}
