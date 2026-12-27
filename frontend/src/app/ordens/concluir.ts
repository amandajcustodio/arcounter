import { DecimalPipe } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';
import { Passos } from '../comum/passos';

/** Marca um item, ou uma peça dele, como pronto. Com mais de uma unidade, também dá para marcar uma parte. */
@Component({
  selector: 'app-concluir',
  imports: [DecimalPipe, Passos],
  template: `
    <label>
      <input #caixa type="checkbox" [checked]="todos()" [indeterminate]="feitos() > 0 && !todos()" [disabled]="ocupado()"
        [attr.aria-label]="'Concluir ' + nome()" (change)="alternar(caixa)" />
      <span>{{ quantidade() === 1 ? 'Pronto' : 'Todos' }}</span>
    </label>
    @if (quantidade() > 1) {
      <app-passos [min]="entregue()" [max]="quantidade()" [valor]="feitos()" [desativado]="ocupado()"
        [rotulo]="'Unidades concluídas de ' + nome()" (mudou)="mudou.emit($event)" />
      <span class="de">de {{ quantidade() | number }}</span>
    }
  `,
  styles: `
    :host { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
    label { display: flex; align-items: center; gap: 0.5rem; min-height: 2.5rem; margin: 0 0.5rem 0 0; color: var(--texto); cursor: pointer; }
    .de { color: var(--apagado); white-space: nowrap; }
  `,
})
export class Concluir {
  readonly nome = input.required<string>();
  readonly feitos = input.required<number>();
  readonly quantidade = input.required<number>();
  /** O que já foi entregue não pode ser desmarcado. */
  readonly entregue = input(0);
  readonly ocupado = input(false);
  readonly mudou = output<number>();
  protected readonly todos = computed(() => this.feitos() === this.quantidade());

  protected alternar(caixa: HTMLInputElement) {
    // O estado da caixa segue o que o servidor gravar.
    caixa.checked = this.todos();
    caixa.indeterminate = this.feitos() > 0 && !this.todos();
    this.mudou.emit(this.todos() ? this.entregue() : this.quantidade());
  }
}
