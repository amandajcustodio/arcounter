import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { CampoValor } from '../comum/campo-valor';
import { Janela } from '../comum/janela';
import { ReaisPipe, exato, reais } from '../comum/reais';
import { Ordem, Pagamento, paraCampoDataHora, resumir } from '../modelos';

/** Registrar o que o cliente pagou da ordem, em parte ou tudo, e ver, corrigir ou excluir os pagamentos anteriores. */
@Component({
  selector: 'app-pagamentos',
  imports: [Janela, CampoValor, DatePipe, ReaisPipe],
  template: `
    <app-janela [titulo]="'Pagamentos da ordem ' + ordem().id" (fechou)="fechou.emit()">
      <p class="apagado">{{ r().valorPago | reais }} pagos de {{ r().valorTotal | reais }}. Já foram entregues {{ r().valorEntregue | reais }}.</p>
      @if (falta() > 0) {
        <form class="formulario nova-entrega" (submit)="$event.preventDefault(); registrar()">
          <div>
            <label for="valor-pago">Valor pago agora</label>
            <app-campo-valor idCampo="valor-pago" [(valor)]="valor" />
          </div>
          @if (problema()) { <p class="atrasada" role="alert">{{ problema() }}</p> }
          <button type="submit" class="botao primario" [disabled]="ocupado() || !valor() || !!problema()">Registrar pagamento</button>
        </form>
      } @else if (falta() <= -1) {
        <p class="tudo-entregue atrasada">{{ -falta() | reais }} pago a mais do que o total da ordem.</p>
      } @else if (r().valorTotal) {
        <p class="tudo-entregue">Tudo pago.</p>
      } @else {
        <p class="ajuda">Esta ordem está sem preço. Defina o preço dos itens para registrar pagamentos.</p>
      }
      <h3>Histórico</h3>
      <ul class="historico">
        @for (p of ordem().pagamentos; track p.id) {
          <li>
            @if (emEdicao() === p.id) {
              <form (submit)="$event.preventDefault(); salvar(p, d.value)">
                <app-campo-valor rotulo="Valor pago" [(valor)]="valorNovo" />
                <input #d type="datetime-local" required [value]="paraCampoDataHora(p.data)" aria-label="Data do pagamento" />
                <button type="submit" class="link" [disabled]="ocupado() || !valorNovo()">Salvar</button>
                <button type="button" class="link" (click)="emEdicao.set(null)">Cancelar</button>
              </form>
            } @else {
              <strong>{{ p.valor | reais }}</strong>
              <span>{{ p.data | date: "dd/MM/yyyy 'às' HH:mm" }}</span>
              <button type="button" class="link" (click)="valorNovo.set(p.valor); emEdicao.set(p.id)">Corrigir</button>
              <button type="button" class="link perigo" [disabled]="ocupado()" (click)="excluir(p)">Excluir</button>
            }
          </li>
        } @empty {
          <li class="apagado">Nada pago ainda.</li>
        }
      </ul>
    </app-janela>
  `,
  styles: `.historico app-campo-valor { width: 9rem; } .historico app-campo-valor ::ng-deep input { width: 100%; }`,
})
export class Pagamentos {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);

  readonly ordem = input.required<Ordem>();
  readonly mudou = output<Ordem>();
  readonly fechou = output<void>();

  protected readonly paraCampoDataHora = paraCampoDataHora;
  protected readonly ocupado = signal(false);
  protected readonly r = computed(() => resumir(this.ordem()));
  protected readonly falta = computed(() => exato(this.r().valorTotal - this.r().valorPago));
  /** Sugere tudo o que falta; um pagamento parcial é só diminuir. */
  protected readonly valor = linkedSignal<number | null>(() => Math.max(0, this.falta()));
  protected readonly problema = computed(() => ((this.valor() ?? 0) > Math.ceil(this.falta()) ? `Falta pagar só ${reais(this.falta())}.` : ''));
  /** Fecha a edição quando a ordem volta atualizada. */
  protected readonly emEdicao = linkedSignal<Ordem, number | null>({ source: this.ordem, computation: () => null });
  protected readonly valorNovo = signal<number | null>(null);

  protected async registrar() {
    const valor = this.valor();
    if (valor) await this.aplicar(this.api.registrarPagamento(this.ordem().id, valor), `Pagamento registrado: ${reais(valor)}.`);
  }

  protected async salvar(pagamento: Pagamento, data: string) {
    // Só troca o horário se ele foi mexido, para não perder os segundos originais.
    const novaData = data === paraCampoDataHora(pagamento.data) ? pagamento.data : data && new Date(data).toISOString();
    await this.aplicar(this.api.editarPagamento(pagamento.id, this.valorNovo()!, novaData), 'Pagamento corrigido.');
  }

  protected async excluir(pagamento: Pagamento) {
    const sim = await this.avisos.confirmar('Excluir este pagamento?', `O que falta pagar da ordem aumenta em ${reais(pagamento.valor)}.`);
    if (sim) await this.aplicar(this.api.excluirPagamento(pagamento.id), 'Pagamento excluído.');
  }

  private async aplicar(chamada: Promise<Ordem>, sucesso: string) {
    if (this.ocupado()) return;
    this.ocupado.set(true);
    const resposta = await this.avisos.tentar(chamada);
    this.ocupado.set(false);
    if (!resposta) return;
    this.mudou.emit(resposta.valor);
    this.avisos.mostrar(sucesso);
  }
}
