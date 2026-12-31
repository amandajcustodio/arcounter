import { DecimalPipe } from '@angular/common';
import { Component, computed, input, output, signal } from '@angular/core';
import { Janela } from '../comum/janela';
import { FotoItem } from '../itens/foto-item';
import { LinhaOrdem, Ordem, temPecas } from '../modelos';
import { Lancados } from './lancados';
import { Lancar } from './lancar';
import { MateriaisOrdem } from './materiais-ordem';
import { Pecas } from './pecas';
import { ProgressoOrdem } from './progresso-ordem';

/** Lançar os itens de uma ordem sem sair da lista: o que fazer, com quais materiais, e quanto ainda falta juntar. */
@Component({
  selector: 'app-acompanhamento',
  imports: [Janela, ProgressoOrdem, Lancados, Lancar, Pecas, FotoItem, DecimalPipe, MateriaisOrdem],
  template: `
    <app-janela [titulo]="'Lançar itens da ordem ' + ordem().id" [larga]="true" (fechou)="fechou.emit()">
      <app-progresso-ordem [ordem]="ordem()" />

      <div class="abas" role="group" aria-label="Visão">
        <button type="button" [attr.aria-pressed]="aba() === 'itens'" (click)="aba.set('itens')">Por item</button>
        <button type="button" [attr.aria-pressed]="aba() === 'materiais'" (click)="aba.set('materiais')">Total de materiais</button>
      </div>

      @if (aba() === 'itens') {
        <ul>
          @for (l of ordem().itens; track l.id) {
            <li class="fabricar">
              <div class="principal">
                <app-foto-item [foto]="l.foto" [nome]="l.nome" [enquadramento]="l.enquadramento" />
                <div>
                  <h3>{{ l.nome }}</h3>
                  @if (extras(l); as e) { <p class="tipo">{{ e }}</p> }
                </div>
                @if (!temPecas(l)) {
                  <app-lancados [botaoAntes]="true" [nome]="l.nome" [feitos]="l.concluidos" [quantidade]="l.quantidade" [podeLancar]="l.entregue < l.quantidade" (lancar)="lancando.set({ linhaId: l.id })" />
                }
              </div>
              @if (temPecas(l)) {
                <app-pecas [linha]="l" (lancar)="lancando.set({ linhaId: l.id, parte: $event })" />
              }
              @if (l.concluidos < l.quantidade) {
                <p class="tipo legenda">Materiais que ainda faltam para {{ l.quantidade - l.concluidos === 1 ? 'esta unidade' : 'estas ' + (l.quantidade - l.concluidos) + ' unidades' }}</p>
                <ul class="subitens">
                  @for (m of l.materiais; track $index) {
                    <li [class.feita]="!m.restante">
                      <app-foto-item [foto]="m.foto" [nome]="m.nome" [enquadramento]="m.enquadramento" />
                      <strong>{{ m.restante | number }}x</strong> {{ m.nome }}
                    </li>
                  } @empty {
                    <li class="apagado">Sem receita de fabricação informada pelas fontes.</li>
                  }
                </ul>
              }
            </li>
          } @empty {
            <li class="vazio">Esta ordem está sem itens.</li>
          }
        </ul>
      } @else {
        <app-materiais-ordem [ordem]="ordem()" />
      }
    </app-janela>
    @if (linhaLancando(); as l) {
      <app-lancar [linha]="l" [parte]="lancando()?.parte" (salvou)="lancando.set(null); mudou.emit($event)" (fechou)="lancando.set(null)" />
    }
  `,
})
export class Acompanhamento {
  readonly ordem = input.required<Ordem>();
  readonly fechou = output<void>();
  readonly mudou = output<Ordem>();
  protected readonly lancando = signal<{ linhaId: number; parte?: string | number } | null>(null);
  protected readonly linhaLancando = computed(() => this.ordem().itens.find((l) => l.id === this.lancando()?.linhaId));
  protected readonly aba = signal<'itens' | 'materiais'>('itens');

  protected readonly temPecas = temPecas;

  protected extras(l: LinhaOrdem) {
    return [...l.upgrades, ...l.attachments].map((x) => x.nome).join(', ');
  }
}
