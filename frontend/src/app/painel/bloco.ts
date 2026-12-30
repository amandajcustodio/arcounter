import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { reais } from '../comum/reais';
import { Bloco, MedidaPainel, Painel, ROTULO_SITUACAO, SITUACOES, Situacao, porcento } from '../modelos';
import { DADOS, tituloDe } from './arranjo';
import { Colunas } from './colunas';
import { Agrupamento, agrupar } from './periodos';
import { Rosca } from './rosca';

/** Validadas para daltonismo sobre o fundo dos cartões. */
const CORES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b'];
const COR_OUTROS = '#6f7b8d';
/** Quantas partes cabem antes de juntar o resto em "Outros". Na tabela e nos status, cabem todas. */
const LIMITE: Record<string, number> = { rosca: 5, barras: 8 };

const numero = (n: number) => n.toLocaleString('pt-BR');
const reaisCurto = (centavos: number) => 'R$ ' + (centavos / 100).toLocaleString('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

/** Um dado do dashboard, como número, gráfico ou tabela. */
@Component({
  selector: 'app-bloco',
  imports: [RouterLink, Colunas, Rosca],
  template: `
    @if (bloco().tipo === 'numero') {
      <p class="grande">{{ proporcao() ? proporcao()!.parte + '%' : formato()(total()) }}</p>
      @if (detalhe()) { <p class="tipo">{{ detalhe() }}</p> }
    } @else if (proporcao(); as p) {
      @if (bloco().tipo === 'rosca') {
        <div class="com-legenda"><app-rosca [fatias]="p.fatias" [total]="p.total" [centro]="p.parte + '%'" /></div>
      } @else {
        <p class="grande">{{ p.parte }}%</p>
        <progress [value]="p.feito" [max]="p.total || 1" [attr.aria-label]="titulo()"></progress>
      }
      <p class="tipo">{{ detalhe() }}</p>
    } @else if (!total()) {
      <p class="nada">Nada neste período.</p>
    } @else if (bloco().por === 'tempo') {
      @if (bloco().tipo === 'tabela') {
        <div class="rolagem" tabindex="0" role="region" [attr.aria-label]="titulo()">
          <table class="tabela">
            <thead><tr><th>Período</th><th>Total</th></tr></thead>
            <tbody>
              @for (p of pontos(); track p.inicio) {
                @if (p.total) { <tr><th scope="row">{{ p.rotulo }}</th><td>{{ formato()(p.total) }}</td></tr> }
              }
            </tbody>
          </table>
        </div>
      } @else {
        <app-colunas [titulo]="titulo()" [tipo]="bloco().tipo" [pontos]="pontos()" [unidade]="dado().unidade === 'valor' ? 100 : 1" [formato]="formato()" [formatoEixo]="formatoEixo()" />
      }
    } @else if (bloco().tipo === 'barras') {
      <ul>
        @for (p of partes(); track p.id) {
          <li>
            @if (p.status) { <a routerLink="/ordens" [queryParams]="{ status: p.status }">{{ p.nome }}</a> } @else { <span>{{ p.nome }}</span> }
            <strong>{{ formato()(p.total) }}</strong>
            <div><i [style.width.%]="p.largura"></i></div>
          </li>
        }
      </ul>
    } @else {
      <div class="com-legenda">
        @if (bloco().tipo === 'rosca') { <app-rosca [fatias]="partes()" [total]="total()" [centro]="formatoEixo()(total())" rotulo="no total" /> }
        <div class="rolagem" tabindex="0" role="region" [attr.aria-label]="titulo()">
          <table class="tabela">
            <tbody>
              @for (p of partes(); track p.id) {
                <tr>
                  <th scope="row">
                    @if (bloco().tipo === 'rosca') { <i class="cor" [style.background]="p.cor"></i> }
                    @if (p.status) { <a routerLink="/ordens" [queryParams]="{ status: p.status }">{{ p.nome }}</a> } @else { {{ p.nome }} }
                  </th>
                  <td>{{ formato()(p.total) }}</td>
                  <td class="apagado">{{ p.parte }}%</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    }
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .grande { font: 600 2rem/1.2 var(--titulo); overflow-wrap: anywhere; }
    progress { --cor: var(--grafico); margin: 0.5rem 0; }
    .nada { padding: 1.5rem 0; color: var(--apagado); text-align: center; }
    app-colunas { display: block; margin-top: -2.25rem; }
    .rolagem { flex: 1 1 13rem; min-width: 0; max-height: 18rem; overflow-y: auto; }
    .tabela th { overflow-wrap: anywhere; }
    .tabela td { white-space: nowrap; }
    .com-legenda { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 1rem 1.5rem; }
    .cor { display: inline-block; width: 0.75rem; height: 0.75rem; margin-right: 0.5rem; border-radius: 3px; }
    li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.2rem 0.75rem; padding: 0.35rem 0; }
    li span, li a { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    li div { grid-column: 1 / -1; }
    li i { display: block; height: 10px; background: var(--grafico); border-radius: 0 4px 4px 0; }
    a { color: inherit; text-decoration-color: var(--borda-forte); text-underline-offset: 3px; }
  `,
})
export class BlocoPainel {
  readonly bloco = input.required<Bloco>();
  readonly dados = input.required<Painel>();
  readonly agrupamento = input.required<Agrupamento>();

  protected readonly dado = computed(() => DADOS[this.bloco().dado]);
  protected readonly titulo = computed(() => tituloDe(this.bloco()));
  private readonly medida = computed(() => this.dados().medidas[this.bloco().dado as MedidaPainel]);
  protected readonly total = computed(() => this.medida()?.total ?? 0);
  protected readonly formato = computed(() => (this.dado().unidade === 'valor' ? reais : numero));
  protected readonly formatoEixo = computed(() => (this.dado().unidade === 'valor' ? reaisCurto : numero));

  protected readonly proporcao = computed(() => {
    const p = this.dado().proporcao;
    if (!p) return null;
    const { medidas } = this.dados();
    const feito = medidas[p.feito].total;
    const total = p.total.reduce((s, m) => s + medidas[m].total, 0);
    return { feito, total, parte: porcento(feito, total), fatias: [{ id: 'feito', nome: 'Feito', total: feito, cor: 'var(--grafico)' }] };
  });

  /** Embaixo do número: as unidades do valor, ou de quanto é a porcentagem. */
  protected readonly detalhe = computed(() => {
    const p = this.proporcao();
    if (p) return `${this.formato()(p.feito)} de ${this.formato()(p.total)}`;
    if (!this.bloco().dado.endsWith('Valor')) return '';
    const quantidade = this.dados().medidas[this.bloco().dado.replace('Valor', 'Quantidade') as MedidaPainel];
    if (!quantidade) return '';
    const [um, varios] = this.bloco().dado === 'ordensValor' ? ['ordem', 'ordens'] : ['item', 'itens'];
    return `${numero(quantidade.total)} ${quantidade.total === 1 ? um : varios}`;
  });

  protected readonly pontos = computed(() => {
    const { inicio, fim } = this.dados();
    const pontos = agrupar(this.medida().tempo, inicio, fim, this.agrupamento());
    switch (this.bloco().ordem) {
      case 'recentes': return pontos.reverse();
      case 'maiores': return pontos.sort((a, b) => b.total - a.total);
      case 'menores': return pontos.sort((a, b) => a.total - b.total);
      default: return pontos;
    }
  });

  protected readonly partes = computed(() => {
    const { por, ordem, tipo } = this.bloco();
    const grupos = this.medida()[por as 'status' | 'cliente' | 'item'];
    // A cor é do status ou, nos outros, da posição por tamanho; mudar a ordem na tela não troca a cor de ninguém.
    let lista: { id: string; nome: string; total: number; cor: string; status?: Situacao }[] =
      por === 'status'
        ? SITUACOES.map((id, i) => ({ id, nome: ROTULO_SITUACAO[id], total: grupos.find((g) => g.id === id)?.total ?? 0, cor: CORES[i] ?? COR_OUTROS, status: id }))
        : grupos.map((g, i) => ({ ...g, cor: CORES[i] ?? COR_OUTROS }));
    const limite = por === 'status' ? Infinity : (LIMITE[tipo] ?? Infinity);
    const resto = lista.length > limite ? lista.slice(limite) : [];
    if (resto.length) lista = lista.slice(0, limite);
    if (ordem === 'maiores') lista.sort((a, b) => b.total - a.total);
    if (ordem === 'menores') lista.sort((a, b) => a.total - b.total);
    if (ordem === 'nome') lista.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    if (resto.length) lista.push({ id: 'outros', nome: `Outros (${resto.length})`, total: resto.reduce((s, r) => s + r.total, 0), cor: COR_OUTROS });
    const maior = Math.max(1, ...lista.map((p) => p.total));
    return lista.map((p) => ({ ...p, largura: (p.total / maior) * 100, parte: Math.round((p.total / (this.total() || 1)) * 100) }));
  });
}
