import { DecimalPipe } from '@angular/common';
import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { FotoItem } from '../itens/foto-item';
import { Item, NovaLinha, diaLocal } from '../modelos';
import { SeletorItem } from './seletor-item';

@Component({
  selector: 'app-nova-ordem',
  imports: [RouterLink, DecimalPipe, FotoItem, SeletorItem],
  template: `
    <a routerLink="/ordens" class="voltar">Voltar para as ordens</a>
    <div class="cabecalho"><h1>Nova ordem de serviço</h1></div>

    <section class="cartao datas">
      <div>
        <label for="criacao">Data de criação</label>
        <input id="criacao" type="date" [value]="criacao()" (input)="criacao.set($any($event.target).value)" />
      </div>
      <div>
        <label for="prevista">Data prevista para entrega</label>
        <input id="prevista" type="date" [min]="criacao()" [value]="prevista()"
          (input)="prevista.set($any($event.target).value)" />
      </div>
    </section>

    <section class="cartao">
      <h2>Itens da ordem</h2>
      @if (itens(); as cadastro) {
        <app-seletor-item [itens]="cadastro" [usados]="usados()" (adicionar)="adicionar($event)" />
      }
      <ul class="linhas-novas">
        @for (l of linhas(); track l.itemId) {
          <li>
            <app-foto-item [foto]="l.item.foto" [nome]="l.item.nome" />
            <div>
              <strong>{{ l.item.nome }}</strong>
              <p class="apagado">{{ l.item.categoria }}</p>
            </div>
            <input type="number" min="1" step="1" [value]="l.quantidade"
              [attr.aria-label]="'Quantidade de ' + l.item.nome"
              (input)="mudarQuantidade(l.itemId, $any($event.target).valueAsNumber)" />
            <button type="button" class="botao texto-perigo" (click)="remover(l.itemId)"
              [attr.aria-label]="'Remover ' + l.item.nome">Remover</button>
          </li>
        }
      </ul>
    </section>

    <div class="rodape">
      <p class="apagado">Valor de venda da meta: <strong>{{ valorTotal() | number }}</strong></p>
      <button type="button" class="botao primario" [disabled]="salvando()" (click)="salvar()">
        Criar ordem de serviço
      </button>
    </div>
  `,
})
export class NovaOrdemPagina {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);
  private readonly router = inject(Router);
  private readonly seletor = viewChild(SeletorItem);

  protected readonly criacao = signal(diaLocal());
  protected readonly prevista = signal(diaLocal(7));
  protected readonly itens = signal<Item[] | null>(null);
  protected readonly linhas = signal<(NovaLinha & { item: Item })[]>([]);
  protected readonly salvando = signal(false);

  protected readonly usados = computed(() => this.linhas().map((l) => l.itemId));
  protected readonly valorTotal = computed(() =>
    this.linhas().reduce((soma, l) => soma + (l.quantidade || 0) * l.item.valorVenda, 0),
  );

  constructor() {
    this.avisos.tentar(this.api.listarItens()).then((r) => r && this.itens.set(r.valor));
  }

  protected adicionar(linha: NovaLinha) {
    const item = this.itens()?.find((i) => i.id === linha.itemId);
    if (item) this.linhas.update((ls) => [...ls, { ...linha, item }]);
  }

  protected mudarQuantidade(itemId: number, quantidade: number) {
    this.linhas.update((ls) => ls.map((l) => (l.itemId === itemId ? { ...l, quantidade } : l)));
  }

  protected remover(itemId: number) {
    this.linhas.update((ls) => ls.filter((l) => l.itemId !== itemId));
  }

  protected async salvar() {
    // Inclui o item que foi escolhido mas ficou sem clicar em "Adicionar item".
    this.seletor()?.enviar();

    this.salvando.set(true);
    const criada = await this.avisos.tentar(
      this.api.criarOrdem({
        dataCriacao: this.criacao(),
        dataPrevista: this.prevista(),
        itens: this.linhas().map(({ itemId, quantidade }) => ({ itemId, quantidade })),
      }),
    );
    this.salvando.set(false);
    if (criada) {
      this.avisos.mostrar('Ordem criada.');
      this.router.navigate(['/ordens', criada.valor.id]);
    }
  }
}
