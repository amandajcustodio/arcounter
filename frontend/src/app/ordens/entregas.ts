import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, input, linkedSignal, output } from '@angular/core';
import { Janela } from '../comum/janela';
import { Passos } from '../comum/passos';
import { exato, reais } from '../comum/reais';
import { EscolherConta, OpcaoConta } from '../contas/escolher-conta';
import { Entrega, LinhaOrdem, paraCampoDataHora, semConta, temPecas } from '../modelos';

/** Registrar uma entrega e ver, corrigir ou excluir as anteriores. */
@Component({
  selector: 'app-entregas',
  imports: [Janela, Passos, EscolherConta, DatePipe, DecimalPipe],
  template: `
    <app-janela [titulo]="'Entregas de ' + linha().nome" (fechou)="fechou.emit()">
      <p class="apagado">{{ linha().entregue | number }} de {{ linha().quantidade | number }} entregues, {{ linha().concluidos | number }} {{ linha().concluidos === 1 ? 'lançado' : 'lançados' }}.</p>
      @if (linha().restante && !prontos()) {
        <p class="ajuda">Só dá para entregar o que já foi lançado{{ temPecas(linha()) ? ' por completo, com todas as peças' : '' }}. Agora não há nada pronto para entregar.</p>
        <button type="button" class="botao primario" (click)="lancar.emit()">Lançar</button>
      } @else if (linha().restante) {
        <form class="formulario nova-entrega" (submit)="$event.preventDefault(); entregar.emit({ quantidade: quantidade(), contaId: conta() ?? null, valorPago: pago() ? aPagar() : 0 })">
          <div>
            <label for="entrega-qtd">Quantidade a entregar agora</label>
            <app-passos idCampo="entrega-qtd" [max]="prontos()" [valor]="quantidade()" (mudou)="quantidade.set($event)" />
          </div>
          <app-escolher-conta pergunta="De qual conta vai sair?" [opcoes]="opcoes()" [valor]="conta()" [desativado]="ocupado()" (mudou)="conta.set($event)" />
          @if (prontos() < linha().restante) {
            <p class="ajuda">Dá para entregar {{ prontos() | number }} agora. O resto ainda não foi lançado{{ temPecas(linha()) ? ' por completo' : '' }}.</p>
          }
          @if (problema()) { <p class="atrasada" role="alert">{{ problema() }}</p> }
          @if (aPagar() > 0) {
            <app-escolher-conta pergunta="Dar baixa no pagamento também?" [opcoes]="opcoesPago()" [valor]="pago()" [desativado]="ocupado()" (mudou)="pago.set($event)" />
          } @else if (linha().valorUnitario) {
            <p class="ajuda">Esta ordem já está toda paga.</p>
          }
          <button type="submit" class="botao primario" [disabled]="ocupado() || !!problema()">Entregar {{ quantidade() | number }}</button>
        </form>
      } @else {
        <p class="tudo-entregue">Tudo entregue.</p>
      }
      <h3>Histórico</h3>
      <ul class="historico">
        @for (e of linha().entregas; track e.id) {
          <li>
            @if (emEdicao() === e.id) {
              <form (submit)="$event.preventDefault(); salvar(e, q.valueAsNumber, d.value)">
                <input #q type="number" required min="1" [max]="e.quantidade + prontos()" step="1" [value]="e.quantidade" aria-label="Quantidade entregue" />
                <input #d type="datetime-local" required [value]="paraCampoDataHora(e.data)" aria-label="Data da entrega" />
                <button type="submit" class="link" [disabled]="ocupado()">Salvar</button>
                <button type="button" class="link" (click)="emEdicao.set(null)">Cancelar</button>
              </form>
            } @else {
              <strong>{{ e.quantidade | number }}x</strong>
              <span>{{ e.data | date: "dd/MM/yyyy 'às' HH:mm" }}@if (e.conta) {, da conta {{ e.conta }}}</span>
              <button type="button" class="link" (click)="emEdicao.set(e.id)">Corrigir</button>
              <button type="button" class="link perigo" (click)="excluir.emit(e)">Excluir</button>
            }
          </li>
        } @empty {
          <li class="apagado">Nada entregue ainda.</li>
        }
      </ul>
    </app-janela>
  `,
})
export class Entregas {
  readonly linha = input.required<LinhaOrdem>();
  /** O que falta pagar da ordem inteira. */
  readonly faltaPagar = input.required<number>();
  readonly ocupado = input(false);
  /** "valorPago" é o que dar baixa junto; zero se ainda não foi pago. */
  readonly entregar = output<{ quantidade: number; contaId: number | null; valorPago: number }>();
  /** Pediu para lançar o que ainda não dá para entregar. */
  readonly lancar = output<void>();
  readonly editar = output<{ entrega: Entrega; quantidade: number; data: string }>();
  readonly excluir = output<Entrega>();
  readonly fechou = output<void>();

  protected readonly paraCampoDataHora = paraCampoDataHora;
  protected readonly temPecas = temPecas;
  /** Fecha a edição quando o servidor devolve a linha atualizada. */
  protected readonly emEdicao = linkedSignal<LinhaOrdem, number | null>({ source: this.linha, computation: () => null });
  private readonly avulsos = computed(() => Math.max(0, semConta(this.linha())));
  /** Unidades completas que ainda não foram entregues: só elas podem sair. */
  protected readonly prontos = computed(() => Math.max(0, this.linha().concluidos - this.linha().entregue));
  /** Quanto pode sair de cada lugar. */
  private readonly limites = computed(() => {
    const l = this.linha();
    const livre = Math.min(this.prontos(), this.avulsos());
    return [
      ...l.contas.map((c) => ({ id: c.id as number | null, nome: c.nome, maximo: Math.min(this.prontos(), c.quantidade), detalhe: `tem ${c.quantidade}` })),
      ...(livre > 0 ? [{ id: null, nome: 'Sem conta', maximo: livre, detalhe: `tem ${this.avulsos()}` }] : []),
    ];
  });
  protected readonly opcoes = computed<OpcaoConta[]>(() => this.limites());
  /** Só vem marcada quando não há o que escolher. */
  protected readonly conta = linkedSignal<number | null | undefined>(() => (this.limites().length === 1 ? this.limites()[0].id : undefined));
  /** Sugere tudo o que há no primeiro lugar. */
  protected readonly quantidade = linkedSignal(() => Math.max(1, this.limites()[0]?.maximo ?? 0));
  protected readonly problema = computed(() => {
    const limite = this.limites().find((l) => l.id === this.conta());
    if (!limite || this.quantidade() <= limite.maximo) return '';
    return limite.id === null ? `Sem conta, dá para entregar no máximo ${limite.maximo}.` : `A conta ${limite.nome} tem só ${limite.maximo}.`;
  });
  /** O valor desta entrega, até o que ainda falta pagar da ordem. */
  protected readonly aPagar = computed(() => Math.max(0, Math.min(exato(this.quantidade() * this.linha().valorUnitario), this.faltaPagar())));
  /** 1 é sim e 0 é não. Ninguém vem marcado: um pagamento não pode ser suposto. */
  protected readonly pago = linkedSignal<LinhaOrdem, number | null | undefined>({ source: this.linha, computation: () => undefined });
  protected readonly opcoesPago = computed<OpcaoConta[]>(() => [
    { id: 1, nome: 'Sim, já foi pago', detalhe: reais(this.aPagar()) },
    { id: 0, nome: 'Ainda não', detalhe: 'fica a receber' },
  ]);

  protected salvar(entrega: Entrega, quantidade: number, data: string) {
    // Só troca o horário se ele foi mexido, para não perder os segundos originais.
    const novaData = data === paraCampoDataHora(entrega.data) ? entrega.data : data && new Date(data).toISOString();
    this.editar.emit({ entrega, quantidade, data: novaData });
  }
}
