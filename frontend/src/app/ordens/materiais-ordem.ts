import { DecimalPipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { FotoItem } from '../itens/foto-item';
import { Ordem } from '../modelos';

/** Todos os materiais da ordem, somando os itens e as quantidades. */
@Component({
  selector: 'app-materiais-ordem',
  imports: [FotoItem, DecimalPipe],
  template: `
    @if (materiais().length) {
      <table class="tabela">
        <thead><tr><th>Material</th><th>Total</th><th>Já usado</th><th>Falta</th></tr></thead>
        <tbody>
          @for (m of materiais(); track $index) {
            <tr [class.feita]="!m.restante">
              <th scope="row"><app-foto-item [foto]="m.foto" [nome]="m.nome" [enquadramento]="m.enquadramento" />{{ m.nome }}</th>
              <td><strong>{{ m.total | number }}</strong></td>
              <td>{{ m.abatido | number }}</td>
              <td>{{ m.restante ? (m.restante | number) : 'Pronto' }}</td>
            </tr>
          }
        </tbody>
      </table>
    } @else {
      <p class="vazio">Nenhum item desta ordem tem receita de fabricação.</p>
    }
    @if (semReceita(); as nomes) {
      <p class="ajuda">Sem receita informada pelas fontes, fora desta conta: {{ nomes }}.</p>
    }
  `,
})
export class MateriaisOrdem {
  readonly ordem = input.required<Ordem>();

  /** O que falta vem primeiro. */
  protected readonly materiais = computed(() =>
    (this.ordem().materiais ?? []).toSorted((a, b) => Number(!a.restante) - Number(!b.restante) || a.nome.localeCompare(b.nome)),
  );
  protected readonly semReceita = computed(() =>
    [...new Set(this.ordem().itens.filter((l) => !l.partes?.[0].materiais.length).map((l) => l.nome))].join(', '),
  );
}
