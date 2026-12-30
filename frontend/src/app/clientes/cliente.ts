import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Estrelas } from '../comum/estrelas';
import { Icone } from '../comum/icone';
import { Menu } from '../comum/menu';
import { ReaisPipe } from '../comum/reais';
import { FotoItem } from '../itens/foto-item';
import { Cliente, Ordem, ROTULO_SITUACAO, outrosNomes, resumir, somarCompras } from '../modelos';
import { FormCliente } from './form-cliente';

@Component({
  selector: 'app-cliente',
  imports: [RouterLink, DatePipe, DecimalPipe, ReaisPipe, FotoItem, Icone, Estrelas, Menu, FormCliente],
  template: `
    <a routerLink="/clientes" class="voltar"><app-icone nome="voltar" />Clientes</a>
    @if (cliente(); as c) {
      <div class="cabecalho">
        <div>
          <h1>{{ c.exibicao }}</h1>
          @if (outrosNomes(c); as nomes) { <p>{{ nomes }}</p> }
          <p class="datas-ordem">
            <span><span class="apagado">Contato:</span> {{ c.contato || 'não informado' }}</span>
            <span><span class="apagado">Origem:</span> {{ c.origem || 'não informada' }}</span>
          </p>
        </div>
        <div class="acoes">
          <a class="botao primario" routerLink="/ordens/nova" [queryParams]="{ cliente: c.id }"><app-icone nome="adicionar" />Nova ordem</a>
          <button type="button" class="botao" (click)="editando.set(true)"><app-icone nome="editar" />Editar</button>
          <app-menu rotulo="Mais ações do cliente">
            <button type="button" role="menuitem" class="perigo" (click)="excluir(c)"><app-icone nome="excluir" />Excluir cliente</button>
          </app-menu>
        </div>
      </div>

      @if (c.nota || c.comentarioNota || c.observacoes) {
        <section class="cartao notas">
          @if (c.nota || c.comentarioNota) {
            <div>
              <h3>Avaliação</h3>
              <app-estrelas [valor]="c.nota" />
              @if (c.comentarioNota) { <p class="texto-livre">{{ c.comentarioNota }}</p> }
            </div>
          }
          @if (c.observacoes) {
            <div>
              <h3>Observações</h3>
              <p class="texto-livre">{{ c.observacoes }}</p>
            </div>
          }
        </section>
      }

      @if (ordens().length) {
        <section class="cartao" aria-label="Resumo das compras">
          <dl class="numeros">
            <div><dt>Ordens</dt><dd>{{ compras().ordens | number }}</dd></div>
            <div><dt>Total comprado</dt><dd>{{ compras().valor | reais }}</dd></div>
            <div><dt>Em ordens concluídas</dt><dd>{{ compras().valorConcluidas | reais }}</dd></div>
          </dl>
          @if (compras().canceladas; as n) {
            <p class="tipo">{{ n === 1 ? '1 ordem cancelada não entra' : n + ' ordens canceladas não entram' }} nestes números.</p>
          }
        </section>
      }

      <h2>Compras</h2>
      <ul class="lista-ordens compras">
        @for (o of ordens(); track o.id) {
          <li class="cartao compra">
            <div class="ordem-titulo">
              <h3><a [routerLink]="['/ordens', o.id]">Ordem {{ o.id }}</a></h3>
              <span class="situacao" [class]="o.situacao">{{ rotulos[o.situacao] }}</span>
              <p class="tipo">Criada em {{ o.dataCriacao | date: 'dd/MM/yyyy' }}</p>
            </div>
            <ul>
              @for (l of o.itens; track l.id) {
                <li>
                  <app-foto-item [foto]="l.foto" [nome]="l.nome" [enquadramento]="l.enquadramento" />
                  <span>{{ l.quantidade | number }}x {{ l.nome }}</span>
                  <span>{{ l.valorUnitario ? (l.valorTotal | reais) : 'Sem preço' }}</span>
                </li>
              } @empty {
                <li class="apagado">Sem itens</li>
              }
            </ul>
            <p class="precos"><span class="tipo">Total</span><strong>{{ total(o) | reais }}</strong></p>
          </li>
        } @empty {
          <li class="vazio">Nenhuma ordem ainda. Crie uma nova ou abra uma ordem existente e escolha este cliente nela.</li>
        }
      </ul>

      @if (editando()) {
        <app-form-cliente [cliente]="c" (salvou)="cliente.set($event); editando.set(false)" (fechou)="editando.set(false)" />
      }
    } @else {
      <p class="vazio">Carregando o cliente…</p>
    }
  `,
})
export class ClientePagina implements OnInit {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);
  private readonly router = inject(Router);

  /** Vem da rota /clientes/:id */
  readonly id = input.required<string>();
  protected readonly rotulos = ROTULO_SITUACAO;
  protected readonly outrosNomes = outrosNomes;
  protected readonly cliente = signal<Cliente | null>(null);
  protected readonly ordens = signal<Ordem[]>([]);
  protected readonly editando = signal(false);
  protected readonly compras = computed(() => somarCompras(this.ordens()));

  async ngOnInit() {
    const resposta = await this.avisos.tentar(Promise.all([this.api.buscarCliente(this.id()), this.api.listarOrdens()]));
    if (!resposta) {
      this.router.navigate(['/clientes']);
      return;
    }
    const [cliente, ordens] = resposta.valor;
    this.ordens.set(ordens.filter((o) => o.cliente?.id === cliente.id));
    this.cliente.set(cliente);
  }

  protected total(ordem: Ordem) {
    return resumir(ordem).valorTotal;
  }

  protected async excluir(cliente: Cliente) {
    const sim = await this.avisos.confirmar(`Excluir ${cliente.exibicao}?`, 'As ordens deste cliente continuam, mas ficam sem cliente.');
    if (sim && (await this.avisos.tentar(this.api.excluirCliente(cliente.id)))) {
      this.avisos.mostrar('Cliente excluído.');
      this.router.navigate(['/clientes']);
    }
  }
}
