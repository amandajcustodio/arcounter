import { Component, input } from '@angular/core';

/** Foto do item, ou a inicial do nome quando não há foto. */
@Component({
  selector: 'app-foto-item',
  template: `
    @if (foto()) {
      <img [src]="foto()" [alt]="nome()" />
    } @else {
      <span aria-hidden="true">{{ nome().charAt(0) }}</span>
    }
  `,
  styles: `
    :host {
      display: grid;
      place-items: center;
      overflow: hidden;
      background: var(--fundo);
      border-radius: var(--raio);
      color: var(--apagado);
      font: 600 2rem var(--titulo);
      text-transform: uppercase;
    }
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
}
