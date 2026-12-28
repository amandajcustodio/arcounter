import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { ReaisPipe } from '../comum/reais';
import { LinhaOrdem, Ordem, ROTULO_STATUS, pecasDaLinha, resumir } from '../modelos';

/** A ordem em papel (ou PDF). Só aparece na impressão; o que muda na página está no fim de styles.css. */
@Component({
  selector: 'app-folha-ordem',
  imports: [DatePipe, DecimalPipe, ReaisPipe],
  template: `
    <header>
      <div>
        <h1>Ordem {{ ordem().id }}</h1>
        @if (ordem().cliente; as c) { <p>Cliente: <strong>{{ c.nome }}</strong></p> }
        <p>{{ rotulos[ordem().status] }} · Criada em {{ ordem().dataCriacao | date: 'dd/MM/yyyy' }} · Entrega em {{ ordem().dataPrevista | date: 'dd/MM/yyyy' }}</p>
      </div>
      <p class="valor">Total <strong>{{ resumo().valorTotal | reais }}</strong></p>
    </header>
    @if (ordem().observacoes) { <p class="observacoes"><strong>Observações:</strong> {{ ordem().observacoes }}</p> }
    <table>
      <thead><tr><th>Item</th><th>Qtd.</th><th>Fabricados</th><th>Entregues</th><th>Unitário</th><th>Total</th></tr></thead>
      @for (l of ordem().itens; track l.id) {
        <tbody>
          <tr>
            <td>
              <strong>{{ l.nome }}</strong>
              @if (extras(l); as e) { <small>{{ e }}</small> }
              @if (l.contas.length) { <small>Guardado em: {{ guardado(l) }}</small> }
              @if (l.observacao) { <small>Obs.: {{ l.observacao }}</small> }
            </td>
            <td>{{ l.quantidade | number }}</td>
            <td>{{ l.concluidos | number }}</td>
            <td>{{ l.entregue | number }}</td>
            <td>{{ l.valorUnitario ? (l.valorUnitario | reais) : 'Sem preço' }}</td>
            <td>{{ l.valorTotal | reais }}</td>
          </tr>
          @if (l.attachments.length) {
            @for (p of pecas(l); track p.parte) {
              <tr class="peca">
                <td>{{ p.slot ? 'Attachment: ' + p.nome : 'Arma' }}</td><td>{{ l.quantidade | number }}</td><td>{{ p.feitos | number }}</td>
                <td colspan="3">{{ p.feitos === l.quantidade ? 'Pronto' : 'Falta ' + (l.quantidade - p.feitos | number) }}</td>
              </tr>
            }
          }
          @if (materiais()) {
            <tr class="materiais">
              <td colspan="6">
                @if (l.materiais?.length) {
                  <p>Materiais para {{ l.quantidade | number }} {{ l.quantidade === 1 ? 'unidade' : 'unidades' }}</p>
                  <ul>
                    @for (m of l.materiais; track $index) {
                      <li><strong>{{ m.total | number }}x</strong> {{ m.nome }}@if (m.abatido) { ({{ m.restante ? 'faltam ' + (m.restante | number) : 'pronto' }}) }</li>
                    }
                  </ul>
                } @else {
                  <p>As fontes não informam uma receita de fabricação.</p>
                }
              </td>
            </tr>
          }
        </tbody>
      }
      <tbody>
        <tr class="fim">
          <td>Total</td><td>{{ resumo().total | number }}</td><td>{{ resumo().concluidos | number }}</td>
          <td>{{ resumo().entregue | number }}</td><td></td><td>{{ resumo().valorTotal | reais }}</td>
        </tr>
      </tbody>
    </table>
    @if (total() && ordem().materiais?.length) {
      <h2>Total de materiais</h2>
      <table>
        <thead><tr><th>Material</th><th>Total</th><th>Já usado</th><th>Falta</th></tr></thead>
        <tbody>
          @for (m of ordem().materiais; track $index) {
            <tr><td>{{ m.nome }}</td><td>{{ m.total | number }}</td><td>{{ m.abatido | number }}</td><td>{{ m.restante | number }}</td></tr>
          }
        </tbody>
      </table>
    }
  `,
  styles: `
    :host { display: none; }
    @media print { :host { display: block; font-size: 10.5pt; } }
    header { display: flex; align-items: end; justify-content: space-between; gap: 1rem; margin-bottom: 1rem; }
    h1 { font-size: 22pt; }
    h2 { margin: 1.5rem 0 0.5rem; font-size: 14pt; break-after: avoid; }
    .valor { white-space: nowrap; }
    .valor strong { margin-left: 0.4rem; font: 600 22pt/1 var(--titulo); }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 0.35rem 0.4rem; text-align: right; vertical-align: top; border-bottom: 1px solid #bbb; }
    th:first-child, td:first-child { text-align: left; }
    th { font-weight: 600; border-color: #000; }
    tr { break-inside: avoid; }
    tbody { break-inside: avoid; }
    tr:has(+ .materiais, + .peca) td { border: 0; }
    .peca td { padding-block: 0.1rem; }
    .peca td:first-child { padding-left: 1.2rem; }
    .peca + .materiais td { padding-top: 0.35rem; }
    .observacoes { margin-bottom: 1rem; white-space: pre-line; }
    .materiais td { padding: 0 0.4rem 0.7rem 1.2rem; }
    .materiais ul { columns: 3; column-gap: 1.2rem; margin-top: 0.15rem; }
    .materiais li { padding: 0.1rem 0; break-inside: avoid; }
    small { display: block; font-size: 9pt; }
    .fim td { font-weight: 600; border: 0; }
  `,
})
export class FolhaOrdem {
  readonly ordem = input.required<Ordem>();
  /** Materiais embaixo de cada item. */
  readonly materiais = input(true);
  /** Total de materiais da ordem, no fim. */
  readonly total = input(false);
  protected readonly rotulos = ROTULO_STATUS;
  protected readonly resumo = computed(() => resumir(this.ordem()));

  protected readonly pecas = pecasDaLinha;

  protected guardado(l: LinhaOrdem) {
    return l.contas.map((c) => `${c.quantidade}x ${c.nome}`).join(', ');
  }

  /** Os attachments saem em linhas próprias, com o andamento de cada um. */
  protected extras(l: LinhaOrdem) {
    return l.upgrades.map((x) => x.nome).join(', ');
  }
}
