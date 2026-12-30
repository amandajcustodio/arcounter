import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, input, linkedSignal, output } from '@angular/core';
import { Janela } from '../comum/janela';
import { Passos } from '../comum/passos';
import { EscolherConta, OpcaoConta } from '../contas/escolher-conta';
import { Entrega, LinhaOrdem, paraCampoDataHora, semConta } from '../modelos';

/** Registrar uma entrega e ver, corrigir ou excluir as anteriores. */
@Component({
  selector: 'app-entregas',
  imports: [Janela, Passos, EscolherConta, DatePipe, DecimalPipe],
  template: `
    <app-janela [titulo]="'Entregas de ' + linha().nome" (fechou)="fechou.emit()">
      <p class="apagado">{{ linha().entregue | number }} de {{ linha().quantidade | number }} entregues, {{ linha().concluidos | number }} {{ linha().concluidos === 1 ? 'lançado' : 'lançados' }}.</p>
      @if (linha().restante) {
        <form class="formulario nova-entrega" (submit)="$event.preventDefault(); entregar.emit({ quantidade: quantidade(), contaId: conta() ?? null })">
          <div>
            <label for="entrega-qtd">Quantidade a entregar agora</label>
            <app-passos idCampo="entrega-qtd" [max]="linha().restante" [valor]="quantidade()" (mudou)="quantidade.set($event)" />
          </div>
          <app-escolher-conta pergunta="De qual conta vai sair?" [opcoes]="opcoes()" [valor]="conta()" [desativado]="ocupado()" (mudou)="conta.set($event)" />
          @if (problema()) {
            <p class="atrasada" role="alert">{{ problema() }}</p>
          } @else if (aLancar()) {
            <p class="ajuda">{{ aLancar() === 1 ? '1 unidade ainda não foi lançada e será lançada' : (aLancar() | number) + ' unidades ainda não foram lançadas e serão lançadas' }} junto com a entrega.</p>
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
                <input #q type="number" required min="1" [max]="e.quantidade + linha().restante" step="1" [value]="e.quantidade" aria-label="Quantidade entregue" />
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
  readonly ocupado = input(false);
  readonly entregar = output<{ quantidade: number; contaId: number | null }>();
  readonly editar = output<{ entrega: Entrega; quantidade: number; data: string }>();
  readonly excluir = output<Entrega>();
  readonly fechou = output<void>();

  protected readonly paraCampoDataHora = paraCampoDataHora;
  /** Fecha a edição quando o servidor devolve a linha atualizada. */
  protected readonly emEdicao = linkedSignal<LinhaOrdem, number | null>({ source: this.linha, computation: () => null });
  private readonly avulsos = computed(() => Math.max(0, semConta(this.linha())));
  /** Quanto pode sair de cada lugar. Sem conta, vale também o que ainda não foi lançado. */
  private readonly limites = computed(() => {
    const l = this.linha();
    const livre = Math.min(l.restante, this.avulsos() + l.quantidade - l.itemConcluidos);
    return [
      ...l.contas.map((c) => ({ id: c.id as number | null, nome: c.nome, maximo: Math.min(l.restante, c.quantidade), detalhe: `tem ${c.quantidade}` })),
      ...(livre > 0 ? [{ id: null, nome: 'Sem conta', maximo: livre, detalhe: this.avulsos() ? `tem ${this.avulsos()}` : 'ainda não lançado' }] : []),
    ];
  });
  protected readonly opcoes = computed<OpcaoConta[]>(() => this.limites());
  /** Só vem marcada quando não há o que escolher. */
  protected readonly conta = linkedSignal<number | null | undefined>(() => (this.limites().length === 1 ? this.limites()[0].id : undefined));
  /** Sugere o que há na primeira conta; sem nenhuma, o que está pronto ou tudo o que falta. */
  protected readonly quantidade = linkedSignal(() => {
    const [primeiro] = this.limites();
    return Math.max(1, primeiro?.id != null ? primeiro.maximo : this.avulsos() || this.linha().restante);
  });
  protected readonly problema = computed(() => {
    const limite = this.limites().find((l) => l.id === this.conta());
    if (!limite || this.quantidade() <= limite.maximo) return '';
    return limite.id === null ? `Sem conta, dá para entregar no máximo ${limite.maximo}.` : `A conta ${limite.nome} tem só ${limite.maximo}.`;
  });
  protected readonly aLancar = computed(() => (this.conta() === null ? Math.max(0, this.quantidade() - this.avulsos()) : 0));

  protected salvar(entrega: Entrega, quantidade: number, data: string) {
    // Só troca o horário se ele foi mexido, para não perder os segundos originais.
    const novaData = data === paraCampoDataHora(entrega.data) ? entrega.data : data && new Date(data).toISOString();
    this.editar.emit({ entrega, quantidade, data: novaData });
  }
}
