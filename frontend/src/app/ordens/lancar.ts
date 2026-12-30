import { DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Icone } from '../comum/icone';
import { Janela } from '../comum/janela';
import { Passos } from '../comum/passos';
import { EscolherConta, OpcaoConta } from '../contas/escolher-conta';
import { FormConta } from '../contas/form-conta';
import { Conta, LinhaOrdem, Ordem, pecasDaLinha, semConta } from '../modelos';

/** Lançar o que foi fabricado em uma conta do jogo, ou tirar o que foi lançado por engano. */
@Component({
  selector: 'app-lancar',
  imports: [Janela, Passos, Icone, DecimalPipe, EscolherConta, FormConta],
  template: `
    <app-janela [titulo]="'Lançar ' + nome()" (fechou)="fechou.emit()">
      @if (contas()) {
        <form class="formulario" (submit)="$event.preventDefault(); salvar()">
          @if (falta() && lancado()) {
            <div class="niveis" role="group" aria-label="O que fazer">
              <button type="button" [attr.aria-pressed]="!tirando()" (click)="trocar(false)">Lançar</button>
              <button type="button" [attr.aria-pressed]="tirando()" (click)="trocar(true)">Tirar (corrigir)</button>
            </div>
          }
          <p class="situacao-lancar"><strong>{{ feitos() | number }}</strong> de {{ linha().quantidade | number }} já {{ feitos() === 1 ? 'lançado' : 'lançados' }}</p>
          <div>
            <label for="lancar-qtd">{{ tirando() ? 'Quantidade a tirar' : 'Quantidade a lançar' }}</label>
            <div class="quantidade">
              <app-passos idCampo="lancar-qtd" [max]="maximo()" [valor]="quantidade()" [desativado]="salvando()" (mudou)="quantidade.set($event)" />
              @if (quantidade() < maximo()) {
                <button type="button" class="link" (click)="quantidade.set(maximo())">{{ tirando() ? 'Tudo' : 'Tudo o que falta' }} ({{ maximo() | number }})</button>
              }
            </div>
          </div>
          @if (comConta()) {
            <app-escolher-conta [pergunta]="tirando() ? 'Tirar de qual conta?' : 'Em qual conta?'" [opcoes]="opcoes()" [valor]="conta()"
              [desativado]="salvando()" (mudou)="conta.set($event)">
              @if (!tirando()) {
                <button type="button" class="botao" (click)="cadastrando.set(true)"><app-icone nome="adicionar" />Nova conta</button>
              }
            </app-escolher-conta>
          } @else {
            <p class="ajuda">As contas guardam só a arma, então o attachment não pede conta.</p>
          }
          <div class="rodape-janela">
            @if (problema()) { <p class="atrasada" role="alert">{{ problema() }}</p> }
            <button type="submit" class="botao primario" [disabled]="salvando() || !!problema()">{{ tirando() ? 'Tirar' : 'Lançar' }} {{ quantidade() | number }}</button>
          </div>
        </form>
      } @else {
        <p class="vazio">Carregando as contas…</p>
      }
    </app-janela>
    @if (cadastrando()) { <app-form-conta (salvou)="cadastrada($event)" (fechou)="cadastrando.set(false)" /> }
  `,
  styles: `
    .situacao-lancar { color: var(--apagado); }
    .situacao-lancar strong { font: 600 2rem/1 var(--titulo); color: var(--texto); }
    .quantidade { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; }
  `,
})
export class Lancar implements OnInit {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);

  readonly linha = input.required<LinhaOrdem>();
  /** "arma" ou o id do attachment. Sem ela, vale para o item inteiro, com os attachments. */
  readonly parte = input<string | number>();
  readonly salvou = output<Ordem>();
  readonly fechou = output<void>();

  protected readonly contas = signal<Conta[] | null>(null);
  protected readonly cadastrando = signal(false);
  protected readonly salvando = signal(false);
  protected readonly quantidade = signal(1);
  protected readonly conta = signal<number | null | undefined>(undefined);

  private readonly pecas = computed(() => pecasDaLinha(this.linha()).filter((p) => this.parte() === undefined || p.parte === this.parte()));
  protected readonly nome = computed(() => (this.pecas().length === 1 ? this.pecas()[0].nome : this.linha().nome));
  protected readonly comConta = computed(() => this.pecas().some((p) => p.parte === 'arma'));
  protected readonly feitos = computed(() => Math.min(...this.pecas().map((p) => p.feitos)));
  protected readonly falta = computed(() => this.linha().quantidade - Math.max(...this.pecas().map((p) => p.feitos)));
  /** O que dá para tirar: o que já foi entregue fica. */
  protected readonly lancado = computed(() => Math.max(0, this.feitos() - this.linha().entregue));
  protected readonly tirando = linkedSignal(() => !this.falta());
  protected readonly maximo = computed(() => (this.tirando() ? this.lancado() : this.falta()));
  protected readonly opcoes = computed<OpcaoConta[]>(() => {
    const { contas: guardado } = this.linha();
    if (this.tirando()) {
      const avulsos = semConta(this.linha());
      return [
        ...guardado.map((c) => ({ id: c.id, nome: c.nome, detalhe: `tem ${c.quantidade}` })),
        ...(avulsos > 0 ? [{ id: null, nome: 'Sem conta', detalhe: `tem ${avulsos}` }] : []),
      ];
    }
    const em = (id: number) => guardado.find((c) => c.id === id)?.quantidade;
    return [
      ...(this.contas() ?? []).map((c) => ({ id: c.id, nome: c.nome, detalhe: em(c.id) ? `${c.plataforma}, tem ${em(c.id)}` : c.plataforma })),
      { id: null, nome: 'Sem conta', detalhe: 'dá para informar depois' },
    ];
  });
  protected readonly problema = computed(() => {
    const id = this.conta();
    if (!this.tirando() || !this.comConta() || id === undefined) return '';
    const tem = id === null ? semConta(this.linha()) : (this.linha().contas.find((c) => c.id === id)?.quantidade ?? 0);
    return this.quantidade() > tem ? `Aí só há ${tem}.` : '';
  });

  async ngOnInit() {
    const resposta = await this.avisos.tentar(this.api.listarContas());
    if (!resposta) return this.fechou.emit();
    this.contas.set(resposta.valor);
    this.sugerir();
  }

  protected trocar(tirando: boolean) {
    this.tirando.set(tirando);
    this.quantidade.set(1);
    this.sugerir();
  }

  /** Com uma conta só, ela já vem marcada. */
  private sugerir() {
    const contas = this.opcoes().filter((o) => o.id !== null);
    this.conta.set(contas.length === 1 ? contas[0].id : undefined);
  }

  protected cadastrada(conta: Conta) {
    this.cadastrando.set(false);
    this.contas.update((cs) => [...(cs ?? []), conta]);
    this.conta.set(conta.id);
  }

  protected async salvar() {
    if (this.salvando()) return;
    const [quantidade, tirar] = [this.quantidade(), this.tirando()];
    this.salvando.set(true);
    const resposta = await this.avisos.tentar(
      this.api.lancar(this.linha().id, { quantidade, tirar, parte: this.parte(), contaId: this.comConta() ? (this.conta() ?? null) : null }),
    );
    this.salvando.set(false);
    if (!resposta) return;
    this.avisos.mostrar(`${tirar ? 'Tirado dos lançados' : 'Lançado'}: ${quantidade}x ${this.nome()}.`);
    this.salvou.emit(resposta.valor);
  }
}
