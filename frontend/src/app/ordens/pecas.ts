import { DecimalPipe } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';
import { LinhaOrdem, ROTULO_SLOT, pecasDaLinha } from '../modelos';
import { Lancados } from './lancados';

/** A arma e cada attachment dela, lançados um a um. A arma só está concluída com todos prontos. */
@Component({
  selector: 'app-pecas',
  imports: [Lancados, DecimalPipe],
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
          <app-lancados [nome]="p.nome" [feitos]="p.feitos" [quantidade]="linha().quantidade" [podeLancar]="linha().entregue < linha().quantidade" (lancar)="lancar.emit(p.parte)" />
        </li>
      }
    </ul>
    <p class="tipo">A arma só conta como concluída quando ela e todos os attachments foram lançados.</p>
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
  /** "arma" ou o id do attachment. */
  readonly lancar = output<string | number>();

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
