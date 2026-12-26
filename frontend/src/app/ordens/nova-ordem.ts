import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Janela } from '../comum/janela';
import { ReaisPipe } from '../comum/reais';
import { Cadastro } from '../itens/cadastro';
import { FotoItem } from '../itens/foto-item';
import { NovaLinha, diaLocal } from '../modelos';
import { FormLinha } from './form-linha';

@Component({
  selector: 'app-nova-ordem',
  imports: [RouterLink, ReaisPipe, FotoItem, FormLinha, Janela],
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

    @if (cadastro.itens(); as itens) {
      @if (cadastro.catalogo(); as catalogo) {
        <section class="cartao">
          <h2>Itens da ordem</h2>
          <app-form-linha #novo [itens]="itens" [catalogo]="catalogo" (enviou)="adicionar($event)" />
          <ul class="linhas-novas">
            @for (l of detalhadas(); track l.chave) {
              <li>
                <app-foto-item [foto]="l.item.foto" [nome]="l.item.nome" [enquadramento]="l.item.enquadramento" />
                <div>
                  <strong>{{ l.item.nome }}</strong>
                  <p class="apagado">{{ l.item.categoria }}{{ l.config.length ? ' · ' + l.config.join(', ') : '' }}</p>
                  @if (l.linha.observacao) { <p class="apagado">{{ l.linha.observacao }}</p> }
                </div>
                <input type="number" min="1" step="1" [value]="l.linha.quantidade" [attr.aria-label]="'Quantidade de ' + l.item.nome"
                  (input)="mudar(l.chave, { quantidade: $any($event.target).valueAsNumber })" />
                <p class="precos"><strong class="dinheiro">{{ l.total | reais }}</strong><span class="apagado">{{ l.unitario | reais }} cada</span></p>
                <div class="acoes">
                  <button type="button" class="botao" [attr.aria-label]="'Editar ' + l.item.nome" (click)="editando.set(l.chave)">Editar</button>
                  <button type="button" class="botao texto-perigo" [attr.aria-label]="'Remover ' + l.item.nome" (click)="remover(l.chave)">Remover</button>
                </div>
              </li>
            }
          </ul>
        </section>
        @if (emEdicao(); as l) {
          <app-janela [titulo]="'Editar ' + l.item.nome" (fechou)="editando.set(null)">
            <app-form-linha prefixo="editar-" [itens]="itens" [catalogo]="catalogo" [inicial]="l.inicial" (enviou)="salvarEdicao(l.chave, l.inicial.valorBase, $event)" />
          </app-janela>
        }
      }
    }

    <div class="rodape">
      <p>Valor total da ordem: <strong class="dinheiro grande">{{ valorTotal() | reais }}</strong></p>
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
  protected readonly cadastro = inject(Cadastro);
  private readonly formulario = viewChild<FormLinha>('novo');

  protected readonly criacao = signal(diaLocal());
  protected readonly prevista = signal(diaLocal(7));
  protected readonly linhas = signal<{ chave: number; linha: NovaLinha }[]>([]);
  protected readonly editando = signal<number | null>(null);
  protected readonly salvando = signal(false);
  private proxima = 1;

  protected readonly detalhadas = computed(() => {
    const itens = this.cadastro.itens() ?? [];
    return this.linhas().flatMap(({ chave, linha }) => {
      const item = itens.find((i) => i.id === linha.itemId);
      if (!item) return [];
      const attachments = itens.filter((i) => linha.attachments.includes(i.id));
      const arma = this.cadastro.catalogo()?.armas.find((a) => a.id === item.arma);
      const upgrades = (arma?.upgrades ?? []).filter((u) => linha.upgrades.includes(u.id));
      const valorBase = linha.valorBase ?? item.valorVenda;
      const unitario =
        valorBase + attachments.reduce((s, a) => s + a.valorVenda, 0) + upgrades.reduce((s, u) => s + u.valor, 0);
      return {
        chave,
        linha,
        item,
        inicial: { ...linha, valorBase },
        config: [...attachments, ...upgrades].map((x) => x.nome),
        unitario,
        total: unitario * (linha.quantidade || 0),
      };
    });
  });
  protected readonly emEdicao = computed(() => this.detalhadas().find((l) => l.chave === this.editando()));
  protected readonly valorTotal = computed(() => this.detalhadas().reduce((soma, l) => soma + l.total, 0));

  constructor() {
    this.cadastro.carregar();
  }

  protected adicionar(linha: NovaLinha) {
    this.linhas.update((ls) => [...ls, { chave: this.proxima++, linha }]);
  }

  protected mudar(chave: number, dados: Partial<NovaLinha>) {
    this.linhas.update((ls) => ls.map((l) => (l.chave === chave ? { ...l, linha: { ...l.linha, ...dados } } : l)));
  }

  protected salvarEdicao(chave: number, valorAnterior: number, dados: NovaLinha) {
    const antes = this.linhas().find((l) => l.chave === chave)?.linha;
    // "valorBase" só vem quando foi alterado; senão, continua o que já valia.
    const valorBase = dados.valorBase ?? (antes?.valorBase === undefined ? undefined : valorAnterior);
    this.mudar(chave, { ...dados, valorBase });
    this.editando.set(null);
  }

  protected remover(chave: number) {
    this.linhas.update((ls) => ls.filter((l) => l.chave !== chave));
  }

  protected async salvar() {
    // Inclui o item que foi escolhido mas ficou sem clicar em "Adicionar item".
    this.formulario()?.enviar();

    this.salvando.set(true);
    const criada = await this.avisos.tentar(
      this.api.criarOrdem({
        dataCriacao: this.criacao(),
        dataPrevista: this.prevista(),
        itens: this.linhas().map((l) => l.linha),
      }),
    );
    this.salvando.set(false);
    if (criada) {
      this.avisos.mostrar('Ordem criada.');
      this.router.navigate(['/ordens', criada.valor.id]);
    }
  }
}
