import { DecimalPipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { ReaisPipe } from '../comum/reais';
import { Ordem, resumir } from '../modelos';

/** Andamento da fabricação e do valor. Um não é calculado a partir do outro. */
@Component({
  selector: 'app-progresso-ordem',
  imports: [DecimalPipe, ReaisPipe],
  template: `
    <div>
      <p><span>Fabricação</span><strong>{{ r().percentual }}%</strong></p>
      <progress [value]="r().concluidos" [max]="r().total || 1" [class.concluida]="r().percentual === 100" aria-label="Progresso de fabricação"></progress>
      <p class="apagado">{{ r().concluidos | number }} de {{ r().total | number }} itens concluídos</p>
    </div>
    <div>
      <p><span>Valor atingido</span><strong>{{ r().percentualValor }}%</strong></p>
      <progress [value]="r().valorConcluido" [max]="r().valorTotal || 1" [class.concluida]="r().percentualValor === 100" aria-label="Progresso financeiro"></progress>
      <p class="apagado">
        <strong class="dinheiro">{{ r().valorConcluido | reais }}</strong> de {{ r().valorTotal | reais }}.
        Faltam {{ r().valorTotal - r().valorConcluido | reais }}
      </p>
    </div>
  `,
  styles: `
    :host { display: grid; grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr)); gap: 1rem 2rem; }
    p:first-child { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 0.35rem; }
    p:first-child strong { font: 600 1.5rem var(--titulo); }
    p.apagado { margin-top: 0.35rem; }
  `,
})
export class ProgressoOrdem {
  readonly ordem = input.required<Ordem>();
  protected readonly r = computed(() => resumir(this.ordem()));
}
