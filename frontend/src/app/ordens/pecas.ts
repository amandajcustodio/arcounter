import { DecimalPipe } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';
import { LinhaOrdem, ROTULO_SLOT, pecasDaLinha } from '../modelos';
import { Concluir } from './concluir';

export interface Marcacao {
  concluidos: number;
  /** "arma" ou o id do attachment. Sem ela, vale para a linha inteira. */
  parte?: string | number;
}

/** A arma e cada attachment dela, marcados um a um. A arma só está concluída com todos prontos. */
@Component({
  selector: 'app-pecas',
  imports: [Concluir, DecimalPipe],
  template: `
    <div class="resumo-pecas" [class.completa]="completa()">
      @if (completa()) {
        <strong>✓ {{ linha().quantidade === 1 ? 'Arma 100% concluída' : 'Todas as armas 100% concluídas' }}</strong>
        <span>A arma e todos os attachments estão prontos.</span>
      } @else {
        <strong>{{ linha().quantidade === 1 ? 'Arma ainda não concluída' : (linha().concluidos | number) + ' de ' + (linha().quantidade | number) + ' armas concluídas' }}</strong>
        <span>Falta: {{ falta() }}</span>
      }
    </div>
    <ul>
      @for (p of pecas(); track p.parte) {
        <li [class.pronta]="p.feitos === linha().quantidade" [class.attachment]="p.parte !== 'arma'">
          <div>
            <span class="tipo">{{ p.slot ? 'Attachment · ' + rotulosSlot[p.slot] : 'Arma' }}</span>
            <strong>{{ p.nome }}</strong>
          </div>
          <app-concluir [nome]="p.nome" [feitos]="p.feitos" [quantidade]="linha().quantidade" [entregue]="linha().entregue" [ocupado]="ocupado()"
            (mudou)="marcou.emit({ concluidos: $event, parte: p.parte })" />
        </li>
      }
    </ul>
    <p class="tipo">A arma só conta como concluída quando ela e todos os attachments estão marcados.</p>
  `,
  styles: `
    :host { display: block; margin-top: 0.75rem; padding: 0.75rem 1rem; background: var(--campo); border-radius: var(--raio); }
    .resumo-pecas { display: flex; flex-wrap: wrap; gap: 0 0.75rem; padding-bottom: 0.5rem; }
    .resumo-pecas strong { color: var(--amarelo); }
    .resumo-pecas.completa strong { color: var(--verde); }
    li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.25rem 1rem; padding: 0.4rem 0 0.4rem 0.75rem; border-left: 3px solid var(--borda-forte); }
    li.attachment { margin-left: 1.5rem; }
    li.pronta { border-color: var(--verde); }
    li .tipo { display: block; }
    ul + .tipo { margin-top: 0.5rem; }
  `,
})
export class Pecas {
  readonly linha = input.required<LinhaOrdem>();
  readonly ocupado = input(false);
  readonly marcou = output<Marcacao>();

  protected readonly rotulosSlot = ROTULO_SLOT;
  protected readonly pecas = computed(() => pecasDaLinha(this.linha()));
  protected readonly completa = computed(() => this.linha().concluidos === this.linha().quantidade);
  protected readonly falta = computed(() => {
    const { quantidade } = this.linha();
    return this.pecas()
      .filter((p) => p.feitos < quantidade)
      .map((p) => (quantidade > 1 ? `${quantidade - p.feitos}x ${p.nome}` : p.nome))
      .join(', ');
  });
}
