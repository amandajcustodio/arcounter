import { Component, computed, inject, input, output, signal } from '@angular/core';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Opcao, Seletor } from '../comum/seletor';
import { Cliente } from '../modelos';
import { FormCliente } from './form-cliente';

/** Escolhe o cliente de uma ordem, ou cadastra um na hora. */
@Component({
  selector: 'app-campo-cliente',
  imports: [Seletor, FormCliente],
  template: `
    <div class="topo-campo">
      <label for="cliente-da-ordem">Cliente</label>
      <button type="button" class="link" [disabled]="ocupado()" (click)="cadastrando.set(true)">Novo cliente</button>
    </div>
    <app-seletor idCampo="cliente-da-ordem" [opcoes]="opcoes()" [valor]="valor() ?? 0" [desativado]="ocupado() || !clientes()"
      (mudou)="mudou.emit($event || null)" />
    @if (cadastrando()) { <app-form-cliente (salvou)="cadastrado($event)" (fechou)="cadastrando.set(false)" /> }
  `,
  styles: `
    :host { display: block; }
    .topo-campo { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; }
  `,
})
export class CampoCliente {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);

  readonly valor = input.required<number | null>();
  readonly ocupado = input(false);
  readonly mudou = output<number | null>();

  protected readonly clientes = signal<Cliente[] | null>(null);
  protected readonly cadastrando = signal(false);
  /** Só o nome de exibição aparece; a busca encontra também pelo resto. */
  protected readonly opcoes = computed<Opcao<number>[]>(() => [
    { valor: 0, rotulo: 'Sem cliente' },
    ...(this.clientes() ?? []).map((c) => ({ valor: c.id, rotulo: c.exibicao, busca: [c.nome, ...c.nicks, c.contato, c.origem].join(' ') })),
  ]);

  constructor() {
    this.carregar();
  }

  protected cadastrado(cliente: Cliente) {
    this.cadastrando.set(false);
    this.clientes.update((cs) => [...(cs ?? []), cliente].sort((a, b) => a.exibicao.localeCompare(b.exibicao, 'pt-BR')));
    this.mudou.emit(cliente.id);
  }

  private async carregar() {
    const resposta = await this.avisos.tentar(this.api.listarClientes());
    if (resposta) this.clientes.set(resposta.valor);
  }
}
