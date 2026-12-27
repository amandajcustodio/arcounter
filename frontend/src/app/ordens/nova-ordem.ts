import { DecimalPipe } from '@angular/common';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { CampoCliente } from '../clientes/campo-cliente';
import { Icone } from '../comum/icone';
import { Passos } from '../comum/passos';
import { ReaisPipe } from '../comum/reais';
import { Cadastro } from '../itens/cadastro';
import { FotoItem } from '../itens/foto-item';
import { Entrada } from '../itens/vitrine';
import { Item, NovaLinha, diaLocal } from '../modelos';
import { EscolherItem } from './escolher-item';
import { FormLinha } from './form-linha';
import { Rascunho, linhaSimples } from './rascunho';

@Component({
  selector: 'app-nova-ordem',
  imports: [RouterLink, DecimalPipe, ReaisPipe, FotoItem, FormLinha, EscolherItem, Passos, Icone, CampoCliente],
  template: `
    <a routerLink="/ordens" class="voltar"><app-icone nome="voltar" />Ordens</a>
    <div class="cabecalho">
      <div>
        <h1>Nova ordem</h1>
        <p class="apagado">Clique nos itens para colocar na ordem. Nas armas, você escolhe nível, attachments e upgrades.</p>
      </div>
      <p class="total-ordem"><span>Total da ordem</span><strong>{{ valorTotal() | reais }}</strong></p>
    </div>

    @if (cadastro.itens(); as itens) {
      @if (cadastro.catalogo(); as catalogo) {
        <div class="montagem">
          <section aria-label="Escolher itens"><app-escolher-item [naOrdem]="naOrdem()" (escolheu)="escolher($event)" /></section>

          <aside #resumo class="cartao resumo" aria-label="Resumo da ordem">
            <h2>Sua ordem @if (unidades(); as n) { <span>{{ n | number }} {{ n === 1 ? 'item' : 'itens' }}</span> }</h2>
            <ul>
              @for (l of detalhadas(); track l.chave) {
                <li>
                  <app-foto-item [foto]="l.item.foto" [nome]="l.item.nome" [enquadramento]="l.item.enquadramento" />
                  <div>
                    <button type="button" class="nome" [attr.aria-label]="'Editar ' + l.item.nome" (click)="editando.set(l.chave)">{{ l.item.nome }}</button>
                    @if (l.config.length) { <p class="tipo">{{ l.config.join(', ') }}</p> }
                    @if (l.linha.observacao) { <p class="tipo">“{{ l.linha.observacao }}”</p> }
                  </div>
                  <div class="icones">
                    <button type="button" class="botao so-icone" title="Editar" [attr.aria-label]="'Editar ' + l.item.nome" (click)="editando.set(l.chave)"><app-icone nome="editar" /></button>
                    <button type="button" class="botao so-icone apagar" title="Remover" [attr.aria-label]="'Remover ' + l.item.nome" (click)="rascunho.remover(l.chave)"><app-icone nome="excluir" /></button>
                  </div>
                  <app-passos [rotulo]="'Quantidade de ' + l.item.nome" [valor]="l.linha.quantidade" (mudou)="rascunho.mudar(l.chave, comQuantidade(l.linha, $event))" />
                  @if (l.unitario) {
                    <strong class="preco">{{ l.total | reais }}</strong>
                  } @else {
                    <button type="button" class="link preco" (click)="editando.set(l.chave)">Definir preço</button>
                  }
                </li>
              } @empty {
                <li class="vazio">Nenhum item ainda. Escolha um na lista.</li>
              }
            </ul>

            <div class="fecho-ordem">
              <app-campo-cliente [valor]="clienteId()" (mudou)="clienteId.set($event)" />
              <div>
                <label for="prevista">Entregar até</label>
                <input id="prevista" type="date" [min]="criacao()" [value]="prevista()" (input)="prevista.set($any($event.target).value)" />
              </div>
              <details>
                <summary>Criada em {{ criacao() === hoje ? 'hoje' : criacao().split('-').reverse().join('/') }}</summary>
                <label for="criacao">Data de criação</label>
                <input id="criacao" type="date" [value]="criacao()" (input)="criacao.set($any($event.target).value)" />
              </details>
              <div>
                <label for="observacoes">Observações (opcional)</label>
                <textarea id="observacoes" rows="2" maxlength="2000" [value]="observacoes()" (input)="observacoes.set($any($event.target).value)"></textarea>
              </div>
              <p class="soma"><span>Total</span><strong class="total">{{ valorTotal() | reais }}</strong></p>
              @if (semPreco(); as n) {
                <p class="alerta">{{ n === 1 ? '1 item está sem preço e não entra no total.' : n + ' itens estão sem preço e não entram no total.' }}</p>
              }
              <button type="button" class="botao primario" [disabled]="salvando() || !linhas().length" (click)="salvar()">
                {{ salvando() ? 'Criando…' : 'Criar ordem' }}
              </button>
            </div>
          </aside>
        </div>
        @if (linhas().length) {
          <div class="barra-ordem">
            <p><strong>{{ valorTotal() | reais }}</strong> <span class="apagado">{{ unidades() | number }} {{ unidades() === 1 ? 'item' : 'itens' }}</span></p>
            <button type="button" class="botao primario" (click)="resumo.scrollIntoView({ behavior: 'smooth' })">Ver ordem</button>
          </div>
        }

        @if (escolhendo(); as e) {
          <app-form-linha [itens]="itens" [catalogo]="catalogo" [itemInicial]="e.sugerido" [versoes]="e.itens"
            (enviou)="adicionar($event)" (fechou)="escolhendo.set(null)" />
        }
        @if (emEdicao(); as l) {
          <app-form-linha [itens]="itens" [catalogo]="catalogo" [itemInicial]="l.item" [versoes]="l.versoes" [inicial]="l.inicial"
            (enviou)="salvarEdicao(l.chave, $event)" (fechou)="editando.set(null)" />
        }
      }
    } @else {
      <p class="vazio">Carregando o catálogo…</p>
    }
  `,
})
export class NovaOrdemPagina {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);
  private readonly router = inject(Router);
  protected readonly cadastro = inject(Cadastro);
  protected readonly rascunho = inject(Rascunho);
  protected readonly linhas = this.rascunho.linhas;

  /** Vem do endereço, ao criar a ordem pela tela do cliente: /ordens/nova?cliente=3 */
  readonly cliente = input<string>();
  protected readonly clienteId = linkedSignal(() => Number(this.cliente()) || null);

  protected readonly hoje = diaLocal();
  protected readonly criacao = signal(diaLocal());
  protected readonly prevista = signal(diaLocal(7));
  protected readonly observacoes = signal('');
  protected readonly escolhendo = signal<Entrada | null>(null);
  protected readonly editando = signal<number | null>(null);
  protected readonly salvando = signal(false);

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
        versoes: this.versoes(itens, item),
        inicial: { ...linha, valorBase },
        config: [...attachments, ...upgrades].map((x) => x.nome),
        unitario,
        total: unitario * linha.quantidade,
      };
    });
  });
  protected readonly emEdicao = computed(() => this.detalhadas().find((l) => l.chave === this.editando()));
  protected readonly valorTotal = computed(() => this.detalhadas().reduce((soma, l) => soma + l.total, 0));
  protected readonly unidades = computed(() => this.detalhadas().reduce((soma, l) => soma + l.linha.quantidade, 0));
  protected readonly semPreco = computed(() => this.detalhadas().filter((l) => !l.unitario).length);
  protected readonly naOrdem = computed(() => {
    const mapa = new Map<number, number>();
    for (const { linha } of this.linhas()) mapa.set(linha.itemId, (mapa.get(linha.itemId) ?? 0) + linha.quantidade);
    return mapa;
  });

  constructor() {
    this.cadastro.carregar();
  }

  /** Um item comum que já tem preço entra direto; armas e itens sem preço abrem a janela. */
  protected escolher(entrada: Entrada) {
    const item = entrada.sugerido;
    if (item.categoria === 'Armas' || !item.valorVenda) return this.escolhendo.set(entrada);
    const igual = this.linhas().find(({ linha }) => linha.itemId === item.id && linhaSimples(linha));
    if (igual) this.rascunho.mudar(igual.chave, this.comQuantidade(igual.linha, igual.linha.quantidade + 1));
    else this.rascunho.adicionar({ itemId: item.id, quantidade: 1, attachments: [], upgrades: [], observacao: '' });
  }

  protected adicionar(linha: NovaLinha) {
    this.rascunho.adicionar(linha);
    this.escolhendo.set(null);
  }

  protected salvarEdicao(chave: number, linha: NovaLinha) {
    this.rascunho.mudar(chave, linha);
    this.editando.set(null);
  }

  protected comQuantidade(linha: NovaLinha, quantidade: number): NovaLinha {
    return { ...linha, quantidade };
  }

  private versoes(itens: Item[], item: Item) {
    return item.arma && item.jogoId
      ? itens.filter((i) => i.arma === item.arma && i.jogoId).sort((a, b) => a.nivel! - b.nivel!)
      : [];
  }

  protected async salvar() {
    this.salvando.set(true);
    const criada = await this.avisos.tentar(
      this.api.criarOrdem({
        dataCriacao: this.criacao(),
        dataPrevista: this.prevista(),
        clienteId: this.clienteId(),
        observacoes: this.observacoes(),
        itens: this.detalhadas().map((l) => l.linha),
      }),
    );
    this.salvando.set(false);
    if (criada) {
      this.linhas.set([]);
      this.avisos.mostrar('Ordem criada.');
      this.router.navigate(['/ordens', criada.valor.id]);
    }
  }
}
