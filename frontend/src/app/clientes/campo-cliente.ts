import { Component, computed, inject, input, output, signal } from '@angular/core';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Icone } from '../comum/icone';
import { Opcao, Seletor } from '../comum/seletor';
import { Cliente, outrosNomes } from '../modelos';
import { FormCliente } from './form-cliente';

/** Escolhe o cliente de uma ordem, ou cadastra um na hora. */
@Component({
  selector: 'app-campo-cliente',
  imports: [Seletor, FormCliente, Icone],
  template: `
    <label for="cliente-da-ordem">Cliente</label>
    <div class="campo">
      <app-seletor idCampo="cliente-da-ordem" [opcoes]="opcoes()" [valor]="valor() ?? 0" [desativado]="ocupado() || !clientes()"
        (mudou)="mudou.emit($event || null)" />
      <button type="button" class="botao" [disabled]="ocupado()" (click)="cadastrando.set(true)"><app-icone nome="adicionar" />Novo</button>
    </div>
    @if (cadastrando()) { <app-form-cliente (salvou)="cadastrado($event)" (fechou)="cadastrando.set(false)" /> }
  `,
  styles: `
    :host { display: block; }
    .campo { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.5rem; }
    .campo .botao { min-height: 0; }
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
  protected readonly opcoes = computed<Opcao<number>[]>(() => [
    { valor: 0, rotulo: 'Sem cliente' },
    ...(this.clientes() ?? []).map((c) => ({ valor: c.id, rotulo: c.exibicao, detalhe: [outrosNomes(c), c.contato, c.origem].filter(Boolean).join(' · ') })),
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
