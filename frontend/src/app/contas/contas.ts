import { Component, inject, signal } from '@angular/core';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Icone } from '../comum/icone';
import { Conta } from '../modelos';
import { FormConta } from './form-conta';

@Component({
  selector: 'app-contas',
  imports: [Icone, FormConta],
  template: `
    <div class="cabecalho">
      <h1>Contas do jogo</h1>
      @if (contas()?.length) { <button type="button" class="botao primario" (click)="editando.set('nova')"><app-icone nome="adicionar" />Nova conta</button> }
    </div>

    @if (contas(); as todas) {
      @if (todas.length) {
        <ul class="lista-clientes">
          @for (c of todas; track c.id) {
            <li class="cartao conta">
              <div>
                <h2>{{ c.nome }}</h2>
                <p class="apagado">{{ c.plataforma }}@if (c.email) { · {{ c.email }} }</p>
              </div>
              <div class="icones">
                <button type="button" class="botao so-icone" title="Editar" [attr.aria-label]="'Editar ' + c.nome" (click)="editando.set(c)"><app-icone nome="editar" /></button>
                <button type="button" class="botao so-icone apagar" title="Excluir" [attr.aria-label]="'Excluir ' + c.nome" (click)="excluir(c)"><app-icone nome="excluir" /></button>
              </div>
            </li>
          }
        </ul>
      } @else {
        <div class="vazio comeco">
          <h2>Cadastre as contas que você usa para farmar</h2>
          <p class="apagado">Depois, em cada item da ordem, dá para dizer em que conta ele está guardado e quantos há em cada uma.</p>
          <button type="button" class="botao primario" (click)="editando.set('nova')"><app-icone nome="adicionar" />Nova conta</button>
        </div>
      }
    } @else {
      <p class="vazio">Carregando as contas…</p>
    }

    @if (editando(); as e) {
      <app-form-conta [conta]="e === 'nova' ? null : e" (salvou)="editando.set(null); carregar()" (fechou)="editando.set(null)" />
    }
  `,
  styles: `
    .conta { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
    p { overflow-wrap: anywhere; }
  `,
})
export class ContasPagina {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);
  protected readonly contas = signal<Conta[] | null>(null);
  protected readonly editando = signal<Conta | 'nova' | null>(null);

  constructor() {
    this.carregar();
  }

  protected async carregar() {
    const resposta = await this.avisos.tentar(this.api.listarContas());
    if (resposta) this.contas.set(resposta.valor);
  }

  protected async excluir(conta: Conta) {
    const sim = await this.avisos.confirmar(`Excluir a conta ${conta.nome}?`, 'As ordens continuam, mas os itens deixam de mostrar o que estava guardado nela.');
    if (sim && (await this.avisos.tentar(this.api.excluirConta(conta.id)))) {
      this.avisos.mostrar('Conta excluída.');
      await this.carregar();
    }
  }
}
