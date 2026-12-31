import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Icone } from '../comum/icone';
import { Menu } from '../comum/menu';
import { ReaisPipe } from '../comum/reais';
import { FotoItem } from '../itens/foto-item';
import { LinhaOrdem, Ordem, ROTULO_SITUACAO, SITUACOES, Situacao, prazo, resumir } from '../modelos';
import { Acompanhamento } from './acompanhamento';
import { acerto } from './acerto';
import { FiltroOrdens, contarFiltros, filtrarOrdens } from './filtro';
import { FiltrosOrdens } from './filtros-ordens';
import { Pagamentos } from './pagamentos';

const TODAS = 'todas';
const ABAS: Situacao[] = ['em_andamento', 'pendente', 'pausada', 'concluida', 'entregue', 'cancelada'];
/** Aparecem mesmo vazias. */
const FIXAS: string[] = ['concluida', 'entregue'];

@Component({
  selector: 'app-ordens',
  imports: [RouterLink, DatePipe, DecimalPipe, ReaisPipe, FotoItem, Menu, Icone, Acompanhamento, FiltrosOrdens, Pagamentos],
  template: `
    <div class="cabecalho">
      <h1>Ordens de serviço</h1>
      @if (ordens()?.length) { <a routerLink="/ordens/nova" class="botao primario"><app-icone nome="adicionar" />Nova ordem</a> }
    </div>

    @if (ordens(); as todas) {
      @if (todas.length) {
        <section class="cartao" aria-label="Filtros"><app-filtros-ordens /></section>
        @if (filtrando()) {
          <p class="resultado" role="status">
            {{ filtradas().length | number }} de {{ todas.length | number }} {{ todas.length === 1 ? 'ordem' : 'ordens' }} com estes filtros.
            <button type="button" class="link" (click)="filtro.limpar()">Limpar filtros</button>
          </p>
        }
        <div class="abas" role="group" aria-label="Filtrar por status">
          @for (f of filtros(); track f.valor) {
            <button type="button" [attr.aria-pressed]="f.valor === atual()" (click)="filtrar(f.valor)">{{ f.nome }} <span>{{ f.total | number }}</span></button>
          }
        </div>
        @if (cartoes().length) {
          <section class="cartao totais" aria-label="Totais das ordens desta aba">
            <p><strong>{{ totais().ordens | number }} {{ totais().ordens === 1 ? 'ordem' : 'ordens' }}</strong>@if (totais().semCanceladas) {<small>sem contar as canceladas</small>}</p>
            <dl>
              <div><dt>Valor total</dt><dd>{{ totais().valor | reais }}</dd></div>
              <div><dt>Total entregue</dt><dd>{{ totais().entregue | reais }}</dd></div>
              <div><dt>Total pago</dt><dd>{{ totais().pago | reais }}</dd></div>
            </dl>
          </section>
        }
        <ul class="lista-ordens">
          @for (o of cartoes(); track o.ordem.id) {
            <li class="cartao ordem">
              <div class="ordem-titulo">
                <h2><a [routerLink]="['/ordens', o.ordem.id]">Ordem {{ o.ordem.id }}</a></h2>
                @if (o.ordem.cliente; as c) { <p class="nome-cliente">{{ c.nome }}</p> }
                <span class="situacao" [class]="o.ordem.situacao">{{ rotulos[o.ordem.situacao] }}</span>
              </div>
              <div class="ordem-itens">
                <div class="fotos">
                  @for (l of o.ordem.itens.slice(0, 5); track l.id) { <app-foto-item [foto]="l.foto" [nome]="l.nome" [enquadramento]="l.enquadramento" /> }
                </div>
                <p>{{ descricao(o.ordem.itens) }}</p>
              </div>
              <dl>
                <div>
                  <dt>Entrega</dt>
                  <dd [class.atrasada]="o.atrasada" [title]="'Criada em ' + (o.ordem.dataCriacao | date: 'dd/MM/yyyy')">{{ o.ordem.dataPrevista | date: 'dd/MM/yyyy' }}<small>{{ o.prazo }}</small></dd>
                </div>
                <div><dt>Valor</dt><dd>{{ o.valorTotal | reais }}<small>{{ o.valorConcluido | reais }} atingido</small></dd></div>
                <div class="dinheiro"><dt>Entregue</dt><dd [class.completo]="o.valorTotal && o.valorEntregue === o.valorTotal">{{ o.valorEntregue | reais }}@if (o.acerto?.em === 'entregue') {<small class="desencontro">{{ o.acerto!.texto }}</small>}</dd></div>
                <div class="dinheiro"><dt>Pago</dt><dd [class.completo]="o.valorTotal && o.valorPago >= o.valorTotal">{{ o.valorPago | reais }}@if (o.acerto?.em === 'pago') {<small class="desencontro">{{ o.acerto!.texto }}</small>}</dd></div>
              </dl>
              <div class="ordem-progresso">
                <p><span>{{ o.concluidos | number }} de {{ o.total | number }} {{ o.total === 1 ? 'lançado' : 'lançados' }}</span><strong>{{ o.percentual }}%</strong></p>
                <progress [value]="o.concluidos" [max]="o.total || 1" [class.concluida]="o.percentual === 100" aria-label="Progresso dos lançados"></progress>
              </div>
              <div class="acoes">
                <button type="button" class="botao" [attr.aria-label]="(o.aberta ? 'Lançar itens da ordem ' : 'Ver itens da ordem ') + o.ordem.id" [disabled]="!o.total" (click)="abrirLancamento(o.ordem.id)">
                  <app-icone nome="fabricar" />{{ o.aberta ? 'Lançar' : 'Ver itens' }}
                </button>
                <app-menu [rotulo]="'Mais ações da ordem ' + o.ordem.id">
                  <a role="menuitem" [routerLink]="['/ordens', o.ordem.id]"><app-icone nome="editar" />Abrir e editar</a>
                  <button type="button" role="menuitem" (click)="pagando.set(o.ordem)"><app-icone nome="pagamento" />Pagamentos</button>
                  <button type="button" role="menuitem" class="perigo" (click)="excluir(o.ordem)"><app-icone nome="excluir" />Excluir ordem</button>
                </app-menu>
              </div>
            </li>
          } @empty {
            <li class="vazio">
              <p>Nenhuma ordem {{ atual() !== valorTodas ? 'com este status' : '' }}{{ atual() !== valorTodas && filtrando() ? ' e ' : '' }}{{ filtrando() ? 'com estes filtros' : '' }}.</p>
              <button type="button" class="botao" (click)="filtro.limpar(); filtrar(valorTodas)">Mostrar todas</button>
            </li>
          }
        </ul>
      } @else {
        <div class="vazio comeco">
          <h2>Crie sua primeira ordem</h2>
          <ol>
            <li>Escolha as armas e os itens pela foto.</li>
            <li>Defina o preço e a data de entrega.</li>
            <li>Lance o que for fabricando: os materiais que faltam são calculados sozinhos.</li>
          </ol>
          <a routerLink="/ordens/nova" class="botao primario"><app-icone nome="adicionar" />Nova ordem</a>
        </div>
      }
    } @else {
      <p class="vazio">Carregando as ordens…</p>
    }

    @if (lancando(); as o) {
      <app-acompanhamento [ordem]="o" (fechou)="lancando.set(null)" (mudou)="atualizar($event)" />
    }
    @if (pagando(); as o) {
      <app-pagamentos [ordem]="o" (fechou)="pagando.set(null)" (mudou)="atualizar($event)" />
    }
  `,
})
export class OrdensPagina {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);
  private readonly router = inject(Router);

  /** Vem do endereço: /ordens?status=pendente. Sem ele, a tela abre na primeira aba. */
  readonly status = input<string>();
  protected readonly rotulos = ROTULO_SITUACAO;
  protected readonly valorTodas = TODAS;
  protected readonly ordens = signal<Ordem[] | null>(null);
  protected readonly lancando = signal<Ordem | null>(null);
  protected readonly pagando = signal<Ordem | null>(null);
  protected readonly filtro = inject(FiltroOrdens);
  protected readonly filtrando = computed(() => {
    const { visiveis, outros } = contarFiltros(this.filtro.atual());
    return visiveis + outros > 0;
  });
  protected readonly filtradas = computed(() => filtrarOrdens(this.ordens() ?? [], this.filtro.atual()));

  protected readonly filtros = computed(() => {
    const ordens = this.filtradas();
    const contar = (s: string) => ordens.filter((o) => o.situacao === s).length;
    return [
      ...ABAS.map((s) => ({ valor: s as string, nome: s === 'entregue' ? 'Entregues' : ROTULO_SITUACAO[s], total: contar(s) })).filter((f) => f.total || FIXAS.includes(f.valor) || f.valor === this.atual()),
      { valor: TODAS, nome: 'Todas', total: ordens.length },
    ];
  });
  protected readonly atual = computed(() => [TODAS, ...SITUACOES].find((s) => s === this.status()) ?? ABAS[0]);
  protected readonly cartoes = computed(() =>
    this.filtradas()
      .filter((o) => this.atual() === TODAS || o.situacao === this.atual())
      .map((ordem) => {
        const resumo = resumir(ordem);
        return { ordem, prazo: prazo(ordem), aberta: !['concluida', 'cancelada'].includes(ordem.status), acerto: acerto(resumo), ...resumo };
      }),
  );

  /** Soma do que está na lista. Em "Todas", as canceladas ficam de fora, como no dashboard. */
  protected readonly totais = computed(() => {
    const todos = this.cartoes();
    const contados = this.atual() === TODAS ? todos.filter((o) => o.ordem.status !== 'cancelada') : todos;
    const somar = (fn: (o: (typeof todos)[number]) => number) => contados.reduce((soma, o) => soma + fn(o), 0);
    return {
      ordens: contados.length,
      semCanceladas: contados.length < todos.length,
      valor: somar((o) => o.valorTotal),
      entregue: somar((o) => o.valorEntregue),
      pago: somar((o) => o.valorPago),
    };
  });

  constructor() {
    this.carregar();
  }

  protected filtrar(status: string) {
    this.router.navigate([], { queryParams: { status }, replaceUrl: true });
  }

  protected descricao(itens: LinhaOrdem[]) {
    const nomes = itens.slice(0, 3).map((l) => `${l.quantidade}x ${l.nome}`);
    const resto = itens.length - nomes.length;
    return nomes.length ? nomes.join(', ') + (resto > 0 ? ` e mais ${resto}` : '') : 'Sem itens';
  }

  protected async abrirLancamento(id: number) {
    const resposta = await this.avisos.tentar(this.api.buscarOrdem(id));
    if (resposta) this.lancando.set(resposta.valor);
  }

  protected atualizar(nova: Ordem) {
    if (this.lancando()?.id === nova.id) this.lancando.set(nova);
    if (this.pagando()?.id === nova.id) this.pagando.set(nova);
    this.ordens.update((ordens) => (ordens ?? []).map((o) => (o.id === nova.id ? nova : o)));
  }

  protected async excluir(ordem: Ordem) {
    const sim = await this.avisos.confirmar(
      `Excluir a ordem ${ordem.id}?`,
      'Os itens dela e todo o histórico de entregas também serão apagados.',
    );
    if (sim && (await this.avisos.tentar(this.api.excluirOrdem(ordem.id)))) {
      this.avisos.mostrar('Ordem excluída.');
      await this.carregar();
    }
  }

  private async carregar() {
    const resposta = await this.avisos.tentar(this.api.listarOrdens());
    if (resposta) this.ordens.set(resposta.valor);
  }
}
