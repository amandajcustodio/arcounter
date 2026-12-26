import { DecimalPipe } from '@angular/common';
import { Component, computed, input, output, signal } from '@angular/core';
import { Janela } from '../comum/janela';
import { ReaisPipe } from '../comum/reais';
import { FotoItem } from '../itens/foto-item';
import { LinhaOrdem, Ordem } from '../modelos';
import { Concluir } from './concluir';
import { ProgressoOrdem } from './progresso-ordem';

/** Modal de fabricação: o que fazer, com quais materiais, e quanto ainda falta juntar. */
@Component({
  selector: 'app-acompanhamento',
  imports: [Janela, ProgressoOrdem, Concluir, FotoItem, DecimalPipe, ReaisPipe],
  template: `
    <app-janela [titulo]="'Fabricação da ordem ' + ordem().id" [larga]="true" (fechou)="fechou.emit()">
      <app-progresso-ordem [ordem]="ordem()" />

      <div class="abas" role="group" aria-label="Visão">
        <button type="button" [attr.aria-pressed]="aba() === 'itens'" (click)="aba.set('itens')">Por item</button>
        <button type="button" [attr.aria-pressed]="aba() === 'materiais'" (click)="aba.set('materiais')">Materiais restantes</button>
      </div>

      @if (aba() === 'itens') {
        <ul>
          @for (l of ordem().itens; track l.id) {
            <li class="fabricar" [class.feita]="l.concluidos === l.quantidade">
              <div class="principal">
                <app-concluir [linha]="l" [ocupado]="ocupado()" (mudou)="concluir.emit({ linha: l, concluidos: $event })">
                  <app-foto-item [foto]="l.foto" [nome]="l.nome" [enquadramento]="l.enquadramento" />
                  <span>
                    <strong>{{ l.quantidade | number }}x {{ l.nome }}</strong>
                    @if (extras(l); as e) { <small>{{ e }}</small> }
                  </span>
                </app-concluir>
                <span class="dinheiro">{{ l.valorTotal | reais }}</span>
              </div>
              <ul class="subitens">
                @for (m of l.materiais; track $index) {
                  <li>
                    <app-foto-item [foto]="m.foto" [nome]="m.nome" [enquadramento]="m.enquadramento" />
                    <span>{{ m.total | number }}x {{ m.nome }}</span>
                    @if (m.abatido) { <span class="apagado">{{ m.restante ? 'faltam ' + (m.restante | number) : 'abatido' }}</span> }
                  </li>
                } @empty {
                  <li class="apagado">Sem receita de fabricação informada pelas fontes.</li>
                }
              </ul>
            </li>
          } @empty {
            <li class="vazio">Esta ordem está sem itens.</li>
          }
        </ul>
      } @else {
        @if (ordem().materiais?.length) {
          <table class="tabela">
            <thead><tr><th>Material</th><th>Total necessário</th><th>Já abatido</th><th>Falta</th></tr></thead>
            <tbody>
              @for (m of materiais(); track $index) {
                <tr [class.feita]="!m.restante">
                  <th scope="row"><app-foto-item [foto]="m.foto" [nome]="m.nome" [enquadramento]="m.enquadramento" /> {{ m.nome }}</th>
                  <td>{{ m.total | number }}</td>
                  <td>{{ m.abatido | number }}</td>
                  <td><strong>{{ m.restante | number }}</strong></td>
                </tr>
              }
            </tbody>
          </table>
        } @else {
          <p class="vazio">Nenhum item desta ordem tem receita de fabricação.</p>
        }
        @if (semReceita(); as nomes) {
          <p class="apagado nota">Sem receita informada pelas fontes, fora desta conta: {{ nomes }}.</p>
        }
      }
    </app-janela>
  `,
})
export class Acompanhamento {
  readonly ordem = input.required<Ordem>();
  readonly ocupado = input(false);
  readonly fechou = output<void>();
  readonly concluir = output<{ linha: LinhaOrdem; concluidos: number }>();
  protected readonly aba = signal<'itens' | 'materiais'>('itens');

  /** O que falta vem primeiro. */
  protected readonly materiais = computed(() =>
    (this.ordem().materiais ?? []).toSorted((a, b) => Number(!a.restante) - Number(!b.restante) || a.nome.localeCompare(b.nome)),
  );
  protected readonly semReceita = computed(() =>
    [...new Set(this.ordem().itens.filter((l) => !l.partes?.[0].materiais.length).map((l) => l.nome))].join(', '),
  );

  protected extras(l: LinhaOrdem) {
    return [...l.attachments, ...l.upgrades].map((x) => x.nome).join(', ');
  }
}
