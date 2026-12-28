import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, input, signal } from '@angular/core';
import { Acontecimento } from '../modelos';

const VISIVEIS = 10;

/** O que aconteceu com os itens da ordem, do mais novo para o mais antigo. */
@Component({
  selector: 'app-historico-ordem',
  imports: [DatePipe, DecimalPipe],
  template: `
    <section class="cartao" aria-labelledby="titulo-historico">
      <h2 id="titulo-historico">Histórico</h2>
      <ol>
        @for (h of visiveis(); track h.id) {
          <li>
            <!-- Do que é anterior ao histórico só se sabe o dia. -->
            <time class="tipo" [attr.datetime]="h.em">{{ h.em | date: (h.em.length === 10 ? 'dd/MM/yyyy' : "dd/MM/yyyy 'às' HH:mm") }}</time>
            <span>{{ h.texto }}</span>
          </li>
        } @empty {
          <li class="apagado">Nada registrado ainda.</li>
        }
      </ol>
      @if (historico().length > limite) {
        <button type="button" class="link" [attr.aria-expanded]="tudo()" (click)="tudo.set(!tudo())">
          @if (tudo()) { Mostrar só os últimos {{ limite }} } @else { Ver tudo ({{ historico().length | number }}) }
        </button>
      }
    </section>
  `,
  styles: `
    :host { display: block; margin-top: 1.5rem; }
    ol { margin: 0.5rem 0 0; padding: 0; list-style: none; }
    li { display: flex; flex-wrap: wrap; gap: 0 1rem; padding: 0.5rem 0; border-bottom: 1px solid var(--borda); }
    li:last-child { border: 0; }
    time { flex: 0 0 11rem; }
    span { flex: 1 1 16rem; overflow-wrap: anywhere; }
  `,
})
export class HistoricoOrdem {
  readonly historico = input.required<Acontecimento[]>();
  protected readonly limite = VISIVEIS;
  protected readonly tudo = signal(false);
  protected readonly visiveis = computed(() => (this.tudo() ? this.historico() : this.historico().slice(0, VISIVEIS)));
}
