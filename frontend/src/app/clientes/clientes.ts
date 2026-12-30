import { DecimalPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Estrelas } from '../comum/estrelas';
import { Icone } from '../comum/icone';
import { ReaisPipe } from '../comum/reais';
import { Cliente, Ordem, normalizar, outrosNomes, somarCompras } from '../modelos';
import { FormCliente } from './form-cliente';

@Component({
  selector: 'app-clientes',
  imports: [RouterLink, DecimalPipe, ReaisPipe, Icone, Estrelas, FormCliente],
  template: `
    <div class="cabecalho">
      <h1>Clientes</h1>
      @if (clientes()?.length) { <button type="button" class="botao primario" (click)="editando.set('novo')"><app-icone nome="adicionar" />Novo cliente</button> }
    </div>

    @if (clientes(); as todos) {
      @if (todos.length) {
        <div class="filtros">
          <input type="search" class="busca" placeholder="Buscar por nome, nick, contato ou origem" aria-label="Buscar cliente" [value]="termo()" (input)="termo.set($any($event.target).value)" />
        </div>
        <ul class="lista-clientes">
          @for (c of visiveis(); track c.cliente.id) {
            <li class="cartao cliente">
              <div>
                <h2><a [routerLink]="['/clientes', c.cliente.id]">{{ c.cliente.exibicao }}</a></h2>
                @if (outrosNomes(c.cliente); as nomes) { <p class="apagado">{{ nomes }}</p> }
                <p class="apagado">{{ c.cliente.contato || 'Sem contato' }}</p>
                @if (c.cliente.nota) { <app-estrelas [valor]="c.cliente.nota" /> }
              </div>
              <dl>
                <div><dt>Origem</dt><dd>{{ c.cliente.origem || '—' }}</dd></div>
                <div><dt>Ordens</dt><dd>{{ c.ordens | number }}</dd></div>
                <div><dt>Total comprado</dt><dd>{{ c.valor | reais }}</dd></div>
              </dl>
              <div class="icones">
                <button type="button" class="botao so-icone" title="Editar" [attr.aria-label]="'Editar ' + c.cliente.exibicao" (click)="editando.set(c.cliente)"><app-icone nome="editar" /></button>
                <button type="button" class="botao so-icone apagar" title="Excluir" [attr.aria-label]="'Excluir ' + c.cliente.exibicao" (click)="excluir(c.cliente)"><app-icone nome="excluir" /></button>
              </div>
            </li>
          } @empty {
            <li class="vazio">Nenhum cliente encontrado.</li>
          }
        </ul>
      } @else {
        <div class="vazio comeco">
          <h2>Cadastre seu primeiro cliente</h2>
          <p class="apagado">Depois, escolha o cliente ao criar uma ordem para ver aqui tudo o que ele comprou.</p>
          <button type="button" class="botao primario" (click)="editando.set('novo')"><app-icone nome="adicionar" />Novo cliente</button>
        </div>
      }
    } @else {
      <p class="vazio">Carregando os clientes…</p>
    }

    @if (editando(); as e) {
      <app-form-cliente [cliente]="e === 'novo' ? null : e" (salvou)="editando.set(null); carregar()" (fechou)="editando.set(null)" />
    }
  `,
})
export class ClientesPagina {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);

  protected readonly outrosNomes = outrosNomes;
  protected readonly clientes = signal<Cliente[] | null>(null);
  protected readonly termo = signal('');
  protected readonly editando = signal<Cliente | 'novo' | null>(null);
  private readonly ordens = signal<Ordem[]>([]);

  protected readonly visiveis = computed(() => {
    const palavras = normalizar(this.termo().trim()).split(/\s+/);
    return (this.clientes() ?? [])
      .filter((c) => {
        const alvo = normalizar(`${c.nome} ${c.nicks.join(' ')} ${c.contato} ${c.origem}`);
        return palavras.every((p) => alvo.includes(p));
      })
      .map((cliente) => ({ cliente, ...somarCompras(this.ordens().filter((o) => o.cliente?.id === cliente.id)) }));
  });

  constructor() {
    this.carregar();
  }

  protected async carregar() {
    const resposta = await this.avisos.tentar(Promise.all([this.api.listarClientes(), this.api.listarOrdens()]));
    if (!resposta) return;
    const [clientes, ordens] = resposta.valor;
    this.ordens.set(ordens);
    this.clientes.set(clientes);
  }

  protected async excluir(cliente: Cliente) {
    const sim = await this.avisos.confirmar(`Excluir ${cliente.exibicao}?`, 'As ordens deste cliente continuam, mas ficam sem cliente.');
    if (sim && (await this.avisos.tentar(this.api.excluirCliente(cliente.id)))) {
      this.avisos.mostrar('Cliente excluído.');
      await this.carregar();
    }
  }
}
