import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Icone } from '../comum/icone';
import { Menu } from '../comum/menu';
import { ReaisPipe } from '../comum/reais';
import { FotoItem } from '../itens/foto-item';
import { LinhaOrdem, Ordem, ROTULO_STATUS, STATUS, prazo, resumir } from '../modelos';
import { Acompanhamento } from './acompanhamento';
import { Marcacao } from './pecas';

@Component({
  selector: 'app-ordens',
  imports: [RouterLink, DatePipe, DecimalPipe, ReaisPipe, FotoItem, Menu, Icone, Acompanhamento],
  template: `
    <div class="cabecalho">
      <h1>Ordens de serviço</h1>
      @if (ordens()?.length) { <a routerLink="/ordens/nova" class="botao primario"><app-icone nome="adicionar" />Nova ordem</a> }
    </div>

    @if (ordens(); as todas) {
      @if (todas.length) {
        <div class="abas" role="group" aria-label="Filtrar por status">
          @for (f of filtros(); track f.valor) {
            <button type="button" [attr.aria-pressed]="f.valor === atual()" (click)="filtrar(f.valor)">{{ f.nome }} <span>{{ f.total | number }}</span></button>
          }
        </div>
        <ul class="lista-ordens">
          @for (o of cartoes(); track o.ordem.id) {
            <li class="cartao ordem">
              <div class="ordem-titulo">
                <h2><a [routerLink]="['/ordens', o.ordem.id]">Ordem {{ o.ordem.id }}</a></h2>
                @if (o.ordem.cliente; as c) { <p class="nome-cliente">{{ c.nome }}</p> }
                <span class="situacao" [class]="o.ordem.status">{{ rotulos[o.ordem.status] }}</span>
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
              </dl>
              <div class="ordem-progresso">
                <p><span>{{ o.concluidos | number }} de {{ o.total | number }} {{ o.total === 1 ? 'fabricado' : 'fabricados' }}</span><strong>{{ o.percentual }}%</strong></p>
                <progress [value]="o.concluidos" [max]="o.total || 1" [class.concluida]="o.percentual === 100" aria-label="Progresso de fabricação"></progress>
              </div>
              <div class="acoes">
                <button type="button" class="botao" [attr.aria-label]="(o.aberta ? 'Fabricar ordem ' : 'Ver fabricação da ordem ') + o.ordem.id" [disabled]="!o.total" (click)="abrirFabricacao(o.ordem.id)">
                  <app-icone nome="fabricar" />{{ o.aberta ? 'Fabricar' : 'Ver itens' }}
                </button>
                <app-menu [rotulo]="'Mais ações da ordem ' + o.ordem.id">
                  <a role="menuitem" [routerLink]="['/ordens', o.ordem.id]"><app-icone nome="editar" />Abrir e editar</a>
                  <button type="button" role="menuitem" class="perigo" (click)="excluir(o.ordem)"><app-icone nome="excluir" />Excluir ordem</button>
                </app-menu>
              </div>
            </li>
          }
        </ul>
      } @else {
        <div class="vazio comeco">
          <h2>Crie sua primeira ordem</h2>
          <ol>
            <li>Escolha as armas e os itens pela foto.</li>
            <li>Defina o preço e a data de entrega.</li>
            <li>Marque o que for fabricando: os materiais que faltam são calculados sozinhos.</li>
          </ol>
          <a routerLink="/ordens/nova" class="botao primario"><app-icone nome="adicionar" />Nova ordem</a>
        </div>
      }
    } @else {
      <p class="vazio">Carregando as ordens…</p>
    }

    @if (fabricando(); as o) {
      <app-acompanhamento [ordem]="o" [ocupado]="ocupado()" (fechou)="fabricando.set(null)" (concluir)="concluir($event.linha, $event)" />
    }
  `,
})
export class OrdensPagina {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);
  private readonly router = inject(Router);

  /** Vem do endereço: /ordens?status=pendente */
  readonly status = input<string>();
  protected readonly rotulos = ROTULO_STATUS;
  protected readonly ordens = signal<Ordem[] | null>(null);
  protected readonly fabricando = signal<Ordem | null>(null);
  protected readonly ocupado = signal(false);

  protected readonly filtros = computed(() => {
    const ordens = this.ordens() ?? [];
    const contar = (s: string) => ordens.filter((o) => o.status === s).length;
    return [
      { valor: '', nome: 'Todas', total: ordens.length },
      ...STATUS.map((s) => ({ valor: s as string, nome: ROTULO_STATUS[s], total: contar(s) })).filter((f) => f.total || f.valor === this.status()),
    ];
  });
  protected readonly atual = computed(() => STATUS.find((s) => s === this.status()) ?? '');
  protected readonly cartoes = computed(() =>
    (this.ordens() ?? [])
      .filter((o) => !this.atual() || o.status === this.atual())
      .map((ordem) => ({ ordem, prazo: prazo(ordem), aberta: !['concluida', 'cancelada'].includes(ordem.status), ...resumir(ordem) })),
  );

  constructor() {
    this.carregar();
  }

  protected filtrar(status: string) {
    this.router.navigate([], { queryParams: { status: status || null }, replaceUrl: true });
  }

  protected descricao(itens: LinhaOrdem[]) {
    const nomes = itens.slice(0, 3).map((l) => `${l.quantidade}x ${l.nome}`);
    const resto = itens.length - nomes.length;
    return nomes.length ? nomes.join(', ') + (resto > 0 ? ` e mais ${resto}` : '') : 'Sem itens';
  }

  protected async abrirFabricacao(id: number) {
    const resposta = await this.avisos.tentar(this.api.buscarOrdem(id));
    if (resposta) this.fabricando.set(resposta.valor);
  }

  protected async concluir(linha: LinhaOrdem, { concluidos, parte }: Marcacao) {
    this.ocupado.set(true);
    const resposta = await this.avisos.tentar(this.api.concluir(linha.id, concluidos, parte));
    this.ocupado.set(false);
    if (!resposta) return;
    const nova = resposta.valor;
    if (this.fabricando()?.id === nova.id) this.fabricando.set(nova);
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
