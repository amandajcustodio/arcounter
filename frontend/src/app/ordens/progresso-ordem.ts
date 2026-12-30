import { DecimalPipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { ReaisPipe } from '../comum/reais';
import { Ordem, porcento, resumir } from '../modelos';

/** Andamento do que foi lançado, do valor e das entregas. Um não é calculado a partir do outro. */
@Component({
  selector: 'app-progresso-ordem',
  imports: [DecimalPipe, ReaisPipe],
  template: `
    <div>
      <p class="tipo">Lançados</p>
      <p class="numero"><strong>{{ r().percentual }}%</strong> {{ r().concluidos | number }} de {{ r().total | number }}</p>
      <progress [value]="r().concluidos" [max]="r().total || 1" [class.concluida]="r().percentual === 100" aria-label="Progresso dos lançados"></progress>
    </div>
    <div>
      <p class="tipo">Valor atingido ({{ r().percentualValor }}%)</p>
      <p class="numero"><strong>{{ r().valorConcluido | reais }}</strong> de {{ r().valorTotal | reais }}</p>
      <progress [value]="r().valorConcluido" [max]="r().valorTotal || 1" [class.concluida]="r().percentualValor === 100" aria-label="Progresso financeiro"></progress>
      <p class="tipo">Faltam {{ r().valorTotal - r().valorConcluido | reais }}</p>
    </div>
    @if (entregas()) {
      <div>
        <p class="tipo">Entregas</p>
        <p class="numero"><strong>{{ percentualEntregue() }}%</strong> {{ r().entregue | number }} de {{ r().total | number }}</p>
        <progress [value]="r().entregue" [max]="r().total || 1" [class.concluida]="percentualEntregue() === 100" aria-label="Progresso das entregas"></progress>
      </div>
    }
  `,
  styles: `
    :host { display: grid; grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr)); gap: 1.25rem 2.5rem; }
    .numero { margin: 0.1rem 0 0.5rem; color: var(--apagado); }
    .numero strong { margin-right: 0.35rem; font: 600 1.75rem/1.15 var(--titulo); color: var(--texto); }
    progress + .tipo { margin-top: 0.4rem; }
  `,
})
export class ProgressoOrdem {
  readonly ordem = input.required<Ordem>();
  readonly entregas = input(false);
  protected readonly r = computed(() => resumir(this.ordem()));
  protected readonly percentualEntregue = computed(() => porcento(this.r().entregue, this.r().total));
}
