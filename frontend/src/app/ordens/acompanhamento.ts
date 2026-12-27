import { DecimalPipe } from '@angular/common';
import { Component, input, output, signal } from '@angular/core';
import { Janela } from '../comum/janela';
import { FotoItem } from '../itens/foto-item';
import { LinhaOrdem, Ordem } from '../modelos';
import { Concluir } from './concluir';
import { MateriaisOrdem } from './materiais-ordem';
import { Marcacao, Pecas } from './pecas';
import { ProgressoOrdem } from './progresso-ordem';

/** Modal de fabricação: o que fazer, com quais materiais, e quanto ainda falta juntar. */
@Component({
  selector: 'app-acompanhamento',
  imports: [Janela, ProgressoOrdem, Concluir, Pecas, FotoItem, DecimalPipe, MateriaisOrdem],
  template: `
    <app-janela [titulo]="'Fabricar ordem ' + ordem().id" [larga]="true" (fechou)="fechou.emit()">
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
                @if (!l.attachments.length) {
                  <app-concluir [nome]="l.nome" [feitos]="l.concluidos" [quantidade]="l.quantidade" [entregue]="l.entregue" [ocupado]="ocupado()"
                    (mudou)="concluir.emit({ linha: l, concluidos: $event })" />
                }
              </div>
              @if (l.attachments.length) {
                <app-pecas [linha]="l" [ocupado]="ocupado()" (marcou)="concluir.emit({ linha: l, concluidos: $event.concluidos, parte: $event.parte })" />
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
  `,
})
export class Acompanhamento {
  readonly ordem = input.required<Ordem>();
  readonly ocupado = input(false);
  readonly fechou = output<void>();
  readonly concluir = output<Marcacao & { linha: LinhaOrdem }>();
  protected readonly aba = signal<'itens' | 'materiais'>('itens');

  protected extras(l: LinhaOrdem) {
    return [...l.attachments, ...l.upgrades].map((x) => x.nome).join(', ');
  }
}
