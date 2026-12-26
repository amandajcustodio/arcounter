import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, input, linkedSignal, output } from '@angular/core';
import { Janela } from '../comum/janela';
import { Passos } from '../comum/passos';
import { Entrega, LinhaOrdem, paraCampoDataHora } from '../modelos';

/** Registrar uma entrega e ver, corrigir ou excluir as anteriores. */
@Component({
  selector: 'app-entregas',
  imports: [Janela, Passos, DatePipe, DecimalPipe],
  template: `
    <app-janela [titulo]="'Entregas de ' + linha().nome" (fechou)="fechou.emit()">
      <p class="apagado">{{ linha().entregue | number }} de {{ linha().quantidade | number }} entregues, {{ linha().concluidos | number }} {{ linha().concluidos === 1 ? 'fabricado' : 'fabricados' }}.</p>
      @if (linha().restante) {
        <form class="nova-entrega" (submit)="$event.preventDefault(); entregar.emit(quantidade())">
          <div>
            <label for="entrega-qtd">Quantidade a entregar agora</label>
            <app-passos idCampo="entrega-qtd" [max]="linha().restante" [valor]="quantidade()" (mudou)="quantidade.set($event)" />
          </div>
          <button type="submit" class="botao primario" [disabled]="ocupado()">Registrar entrega</button>
        </form>
        @if (quantidade() > prontos()) {
          <p class="ajuda">Entregar também marca as unidades como fabricadas.</p>
        }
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
              <span>{{ e.data | date: "dd/MM/yyyy 'às' HH:mm" }}</span>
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
  readonly entregar = output<number>();
  readonly editar = output<{ entrega: Entrega; quantidade: number; data: string }>();
  readonly excluir = output<Entrega>();
  readonly fechou = output<void>();

  protected readonly paraCampoDataHora = paraCampoDataHora;
  /** Fecha a edição quando o servidor devolve a linha atualizada. */
  protected readonly emEdicao = linkedSignal<LinhaOrdem, number | null>({ source: this.linha, computation: () => null });
  protected readonly prontos = computed(() => this.linha().concluidos - this.linha().entregue);
  /** Sugere o que já está fabricado; se não houver nada pronto, tudo o que falta. */
  protected readonly quantidade = linkedSignal(() => this.prontos() || Math.max(1, this.linha().restante));

  protected salvar(entrega: Entrega, quantidade: number, data: string) {
    // Só troca o horário se ele foi mexido, para não perder os segundos originais.
    const novaData = data === paraCampoDataHora(entrega.data) ? entrega.data : data && new Date(data).toISOString();
    this.editar.emit({ entrega, quantidade, data: novaData });
  }
}
