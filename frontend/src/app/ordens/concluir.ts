import { DecimalPipe } from '@angular/common';
import { Component, input, output } from '@angular/core';
import { Passos } from '../comum/passos';
import { LinhaOrdem } from '../modelos';

/** Checkbox do item principal. Com mais de uma unidade, também dá para marcar uma parte. */
@Component({
  selector: 'app-concluir',
  imports: [DecimalPipe, Passos],
  template: `
    <label>
      <input #caixa type="checkbox" [checked]="linha().concluidos === linha().quantidade"
        [indeterminate]="linha().concluidos > 0 && linha().concluidos < linha().quantidade" [disabled]="ocupado()"
        [attr.aria-label]="'Concluir ' + linha().nome" (change)="alternar(caixa)" />
      <span>{{ linha().quantidade === 1 ? 'Pronto' : 'Todos' }}</span>
    </label>
    @if (linha().quantidade > 1) {
      <app-passos [min]="linha().entregue" [max]="linha().quantidade" [valor]="linha().concluidos" [desativado]="ocupado()"
        [rotulo]="'Unidades concluídas de ' + linha().nome" (mudou)="mudou.emit($event)" />
      <span class="de">de {{ linha().quantidade | number }}</span>
    }
  `,
  styles: `
    :host { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
    label { display: flex; align-items: center; gap: 0.5rem; min-height: 2.5rem; margin: 0 0.5rem 0 0; color: var(--texto); cursor: pointer; }
    .de { color: var(--apagado); white-space: nowrap; }
  `,
})
export class Concluir {
  readonly linha = input.required<LinhaOrdem>();
  readonly ocupado = input(false);
  readonly mudou = output<number>();

  protected alternar(caixa: HTMLInputElement) {
    const { concluidos, quantidade, entregue } = this.linha();
    // O estado da caixa segue o que o servidor gravar.
    caixa.checked = concluidos === quantidade;
    caixa.indeterminate = concluidos > 0 && concluidos < quantidade;
    this.mudou.emit(concluidos === quantidade ? entregue : quantidade);
  }
}
