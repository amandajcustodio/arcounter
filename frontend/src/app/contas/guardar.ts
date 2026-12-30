import { DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Icone } from '../comum/icone';
import { Janela } from '../comum/janela';
import { Passos } from '../comum/passos';
import { Conta, LinhaOrdem } from '../modelos';
import { FormConta } from './form-conta';

/** Quanto de um item da ordem está guardado em cada conta do jogo. */
@Component({
  selector: 'app-guardar',
  imports: [Janela, Passos, Icone, DecimalPipe, FormConta],
  template: `
    <app-janela [titulo]="'Onde está: ' + linha().nome" (fechou)="fechou.emit()">
      @if (contas(); as todas) {
        <p class="apagado">Aqui você divide entre as contas o que foi lançado e ainda não foi entregue: {{ disponiveis() | number }}.</p>
        <ul>
          @for (c of todas; track c.id) {
            <li>
              <div><strong>{{ c.nome }}</strong><span class="tipo">{{ c.plataforma }}</span></div>
              <app-passos [min]="0" [max]="maximo(c.id)" [valor]="em(c.id)" [rotulo]="'Quantidade em ' + c.nome" [desativado]="ocupado()" (mudou)="mudar(c.id, $event)" />
              <button type="button" class="link" [disabled]="ocupado() || falta() <= 0" [attr.aria-label]="'Colocar o resto em ' + c.nome" (click)="mudar(c.id, em(c.id) + falta())">Colocar o resto</button>
            </li>
          } @empty {
            <li class="apagado">Nenhuma conta cadastrada ainda.</li>
          }
        </ul>
        <button type="button" class="botao" (click)="cadastrando.set(true)"><app-icone nome="adicionar" />Nova conta</button>
        <div class="rodape-janela">
          <p>
            <strong>{{ total() | number }} de {{ disponiveis() | number }}</strong> em contas
            @if (falta() > 0) { <span class="apagado">({{ falta() | number }} sem conta)</span> }
            @if (falta() < 0) { <span class="excesso">Tire {{ -falta() | number }} para poder salvar.</span> }
          </p>
          <button type="button" class="botao primario" [disabled]="ocupado() || falta() < 0" (click)="salvou.emit(lista())">Salvar</button>
        </div>
      } @else {
        <p class="vazio">Carregando as contas…</p>
      }
    </app-janela>
    @if (cadastrando()) { <app-form-conta (salvou)="cadastrada($event)" (fechou)="cadastrando.set(false)" /> }
  `,
  styles: `
    ul { margin-bottom: 1rem; }
    li { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; padding: 0.6rem 0; border-bottom: 1px solid var(--borda); }
    li > div { flex: 1 1 10rem; }
    li .tipo { display: block; }
    .excesso { color: var(--vermelho); }
  `,
})
export class Guardar implements OnInit {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);

  readonly linha = input.required<LinhaOrdem>();
  readonly ocupado = input(false);
  readonly salvou = output<{ contaId: number; quantidade: number }[]>();
  readonly fechou = output<void>();

  protected readonly contas = signal<Conta[] | null>(null);
  protected readonly cadastrando = signal(false);
  private readonly quantidades = signal<Record<number, number>>({});
  protected readonly lista = computed(() =>
    Object.entries(this.quantidades()).flatMap(([id, quantidade]) => (quantidade ? [{ contaId: Number(id), quantidade }] : [])),
  );
  protected readonly total = computed(() => this.lista().reduce((soma, c) => soma + c.quantidade, 0));
  protected readonly disponiveis = computed(() => this.linha().itemConcluidos - this.linha().entregue);
  /** Negativo quando há mais em contas do que deveria, o que antes era permitido. */
  protected readonly falta = computed(() => this.disponiveis() - this.total());

  async ngOnInit() {
    this.quantidades.set(Object.fromEntries(this.linha().contas.map((c) => [c.id, c.quantidade])));
    const resposta = await this.avisos.tentar(this.api.listarContas());
    if (resposta) this.contas.set(resposta.valor);
  }

  protected em(contaId: number) {
    return this.quantidades()[contaId] ?? 0;
  }

  protected maximo(contaId: number) {
    return Math.max(0, this.em(contaId) + this.falta());
  }

  protected mudar(contaId: number, quantidade: number) {
    this.quantidades.update((q) => ({ ...q, [contaId]: quantidade }));
  }

  protected cadastrada(conta: Conta) {
    this.cadastrando.set(false);
    this.contas.update((cs) => [...(cs ?? []), conta]);
  }
}
