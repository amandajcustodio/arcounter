import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Compradores, Item } from '../modelos';

const PRIMEIROS = 8;

/** Os clientes que já compraram o item, com o link para o cadastro de cada um. */
@Component({
  selector: 'app-compradores',
  imports: [RouterLink, DatePipe, DecimalPipe],
  template: `
    @if (dados(); as d) {
      @if (item().categoria === 'Armas' && d.clientes.length) { <p class="apagado">Conta todos os níveis desta arma.</p> }
      <ul>
        @for (c of visiveis(); track c.id) {
          <li>
            <a class="nome-cliente" [routerLink]="['/clientes', c.id]">{{ c.nome }}</a>
            <span class="quanto"><strong>{{ c.quantidade | number }}x</strong> em {{ c.ordens | number }} {{ c.ordens === 1 ? 'ordem' : 'ordens' }}</span>
            <span class="apagado">{{ detalhe(c) }}</span>
            <span class="apagado quanto">{{ c.ordens === 1 ? 'em' : 'última em' }} {{ c.ultimaCompra | date: 'dd/MM/yyyy' }}</span>
          </li>
        } @empty {
          <li class="apagado">Nenhum cliente comprou este item ainda.</li>
        }
      </ul>
      @if (d.clientes.length > visiveis().length) {
        <button type="button" class="link" (click)="todos.set(true)">Mostrar todos os {{ d.clientes.length | number }} clientes</button>
      }
      @if (d.semCliente) {
        <p class="apagado">{{ d.clientes.length ? 'Mais ' : '' }}{{ d.semCliente | number }} {{ d.semCliente === 1 ? 'unidade' : 'unidades' }} em ordens sem cliente informado.</p>
      }
    } @else if (falhou()) {
      <p>Não foi possível carregar os clientes. <button type="button" class="link" (click)="carregar()">Tentar de novo</button></p>
    } @else {
      <p class="apagado">Carregando os clientes…</p>
    }
  `,
  styles: `
    li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 1rem; padding: 0.45rem 0; border-bottom: 1px solid var(--borda); }
    li.apagado { border: 0; }
    .nome-cliente { justify-self: start; font-size: 1.1rem; }
    .quanto { text-align: right; }
    ul + p, button + p { margin-top: 0.5rem; }
  `,
})
export class CompradoresItem implements OnInit {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);
  readonly item = input.required<Item>();

  protected readonly dados = signal<Compradores | null>(null);
  protected readonly falhou = signal(false);
  protected readonly todos = signal(false);
  protected readonly visiveis = computed(() => {
    const clientes = this.dados()?.clientes ?? [];
    return this.todos() ? clientes : clientes.slice(0, PRIMEIROS);
  });

  ngOnInit() {
    this.carregar();
  }

  protected async carregar() {
    this.falhou.set(false);
    const resposta = await this.avisos.tentar(this.api.compradoresDoItem(this.item().id));
    if (resposta) this.dados.set(resposta.valor);
    else this.falhou.set(true);
  }

  /** "2x Lynx 1, 1x Lynx 4", ou "1x em Lynx 4" para um attachment. Fica vazio quando só repetiria o nome do item. */
  protected detalhe({ itens }: Compradores['clientes'][number]) {
    const { nome, slot } = this.item();
    if (itens.length === 1 && itens[0].nome === nome) return '';
    return itens.map((i) => `${i.quantidade}x ${slot && i.nome !== nome ? 'em ' : ''}${i.nome}`).join(', ');
  }
}
