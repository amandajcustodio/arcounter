import { DecimalPipe } from '@angular/common';
import { Component, input, output } from '@angular/core';
import { LinhaOrdem } from '../modelos';

/** Checkbox do item principal. Com mais de uma unidade, também dá para marcar uma parte. */
@Component({
  selector: 'app-concluir',
  imports: [DecimalPipe],
  template: `
    <label>
      <input #caixa type="checkbox" [checked]="linha().concluidos === linha().quantidade"
        [indeterminate]="linha().concluidos > 0 && linha().concluidos < linha().quantidade" [disabled]="ocupado()"
        [attr.aria-label]="'Concluir ' + linha().nome" (change)="alternar(caixa)" />
      <ng-content />
    </label>
    @if (linha().quantidade > 1) {
      <div class="passos">
        <button type="button" class="botao" aria-label="Um a menos" [disabled]="ocupado() || linha().concluidos <= linha().entregue"
          (click)="mudou.emit(linha().concluidos - 1)">−</button>
        <input #campo type="number" [min]="linha().entregue" [max]="linha().quantidade" step="1" [value]="linha().concluidos"
          [disabled]="ocupado()" [attr.aria-label]="'Unidades concluídas de ' + linha().nome" (change)="digitar(campo)" />
        <button type="button" class="botao" aria-label="Um a mais" [disabled]="ocupado() || linha().concluidos >= linha().quantidade"
          (click)="mudou.emit(linha().concluidos + 1)">+</button>
        <span class="apagado">de {{ linha().quantidade | number }} concluídos</span>
      </div>
    }
  `,
  styles: `
    :host { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; }
    label { display: flex; align-items: center; gap: 0.6rem; margin: 0; color: var(--texto); cursor: pointer; }
    .passos { display: flex; align-items: center; gap: 0.35rem; }
    .passos .botao { width: 2.6rem; padding: 0; }
    .passos input { width: 4.75rem; text-align: center; }
    .passos span { margin-left: 0.35rem; white-space: nowrap; }
  `,
})
export class Concluir {
  readonly linha = input.required<LinhaOrdem>();
  readonly ocupado = input(false);
  readonly mudou = output<number>();

  protected alternar(caixa: HTMLInputElement) {
    const { concluidos, quantidade, entregue } = this.linha();
    const novo = concluidos === quantidade ? entregue : quantidade;
    // O estado da caixa segue o que o servidor gravar.
    caixa.checked = concluidos === quantidade;
    caixa.indeterminate = concluidos > 0 && concluidos < quantidade;
    this.mudou.emit(novo);
  }

  protected digitar(campo: HTMLInputElement) {
    const novo = campo.valueAsNumber;
    const { concluidos, quantidade, entregue } = this.linha();
    if (Number.isInteger(novo) && novo >= entregue && novo <= quantidade) {
      if (novo !== concluidos) this.mudou.emit(novo);
    } else campo.value = String(concluidos);
  }
}
