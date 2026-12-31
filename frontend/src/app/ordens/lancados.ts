import { DecimalPipe } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';
import { Icone } from '../comum/icone';

/** Total já lançado de um item, ou de uma peça dele, e o botão para lançar mais. O total não diminui com as entregas. */
@Component({
  selector: 'app-lancados',
  imports: [DecimalPipe, Icone],
  host: { '[class.botao-antes]': 'botaoAntes()' },
  template: `
    <div>
      <p><strong>{{ feitos() | number }}</strong> de {{ quantidade() | number }}</p>
      <progress [value]="feitos()" [max]="quantidade()" [class.concluida]="completo()" [attr.aria-label]="'Lançados de ' + nome()"></progress>
    </div>
    @if (podeLancar()) {
      <button type="button" class="botao" [attr.aria-label]="(completo() ? 'Corrigir lançados de ' : 'Lançar ') + nome()" (click)="lancar.emit()">
        <app-icone [nome]="completo() ? 'editar' : 'adicionar'" />{{ completo() ? 'Corrigir' : 'Lançar' }}
      </button>
    }
  `,
  styles: `
    :host { display: flex; align-items: center; gap: 1rem; }
    :host(.botao-antes) .botao { order: -1; min-width: 7.5rem; }
    div { flex: 1; min-width: 6.5rem; }
    :host(.botao-antes) div { min-width: 4rem; max-width: 12rem; }
    p { margin-bottom: 0.3rem; color: var(--apagado); white-space: nowrap; }
    strong { font: 600 1.75rem/1 var(--titulo); color: var(--texto); }
  `,
})
export class Lancados {
  readonly nome = input.required<string>();
  readonly feitos = input.required<number>();
  readonly quantidade = input.required<number>();
  readonly podeLancar = input(true);
  /** Põe o botão antes do total, junto do nome que vem à esquerda. */
  readonly botaoAntes = input(false);
  readonly lancar = output<void>();
  protected readonly completo = computed(() => this.feitos() >= this.quantidade());
}
