import { Component, computed, inject } from '@angular/core';
import { CampoValor } from '../comum/campo-valor';
import { Seletor } from '../comum/seletor';
import { FiltroOrdens, OPCOES_ANDAMENTO, OPCOES_ENTREGA, OPCOES_SEQUENCIA, contarFiltros } from './filtro';

/** Campos para achar ordens. O que está escolhido fica em FiltroOrdens. */
@Component({
  selector: 'app-filtros-ordens',
  imports: [Seletor, CampoValor],
  template: `
    <div class="principais">
      <div class="campo-busca">
        <label for="f-busca">Buscar</label>
        <input id="f-busca" type="search" autocomplete="off" placeholder="Número, cliente ou item" [value]="f().busca" (input)="filtro.mudar({ busca: $any($event.target).value })" />
      </div>
      <div>
        <label for="f-entrega">Data de entrega</label>
        <app-seletor idCampo="f-entrega" [opcoes]="entregas" [valor]="f().entrega" (mudou)="filtro.mudar({ entrega: $event })" />
      </div>
      @if (f().entrega === 'datas') {
        <div><label for="f-entrega-de">Entrega de</label><input id="f-entrega-de" type="date" [value]="f().entregaDe" (change)="filtro.mudar({ entregaDe: $any($event.target).value })" /></div>
        <div><label for="f-entrega-ate">Até</label><input id="f-entrega-ate" type="date" [value]="f().entregaAte" (change)="filtro.mudar({ entregaAte: $any($event.target).value })" /></div>
      }
      <div>
        <label for="f-sequencia">Mostrar primeiro</label>
        <app-seletor idCampo="f-sequencia" [opcoes]="sequencias" [valor]="f().sequencia" (mudou)="filtro.mudar({ sequencia: $event })" />
      </div>
    </div>
    <details [open]="abertos">
      <summary>Mais filtros{{ ligados().outros ? ' (' + ligados().outros + ')' : '' }}</summary>
      <div class="outros">
        <div>
          <label for="f-andamento">Andamento</label>
          <app-seletor idCampo="f-andamento" [opcoes]="andamentos" [valor]="f().andamento" (mudou)="filtro.mudar({ andamento: $event })" />
        </div>
        <fieldset>
          <legend>Data de criação</legend>
          <input type="date" aria-label="Criada de" [value]="f().criadaDe" (change)="filtro.mudar({ criadaDe: $any($event.target).value })" />
          <span>até</span>
          <input type="date" aria-label="Criada até" [value]="f().criadaAte" (change)="filtro.mudar({ criadaAte: $any($event.target).value })" />
        </fieldset>
        <fieldset>
          <legend>Quantidade de itens</legend>
          <input type="number" min="0" step="1" placeholder="Mínimo" aria-label="Mínimo de itens" [value]="f().itensDe || ''" (input)="filtro.mudar({ itensDe: numero($event) })" />
          <span>até</span>
          <input type="number" min="0" step="1" placeholder="Máximo" aria-label="Máximo de itens" [value]="f().itensAte || ''" (input)="filtro.mudar({ itensAte: numero($event) })" />
        </fieldset>
        <fieldset>
          <legend>Valor da ordem</legend>
          <app-campo-valor vazio="Mínimo" rotulo="Valor mínimo" [valor]="f().valorDe" (valorChange)="filtro.mudar({ valorDe: $event ?? 0 })" />
          <span>até</span>
          <app-campo-valor vazio="Máximo" rotulo="Valor máximo" [valor]="f().valorAte" (valorChange)="filtro.mudar({ valorAte: $event ?? 0 })" />
        </fieldset>
      </div>
    </details>
  `,
  styles: `
    :host { display: block; }
    .principais { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(11rem, 100%), 1fr)); gap: 0.75rem; }
    @media (min-width: 900px) { .campo-busca { grid-column: span 2; } }
    @media (max-width: 640px) { .principais { grid-template-columns: repeat(2, minmax(0, 1fr)); } .campo-busca { grid-column: 1 / -1; } }
    details { margin-top: 0.5rem; }
    .outros { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(19rem, 100%), 1fr)); gap: 0.75rem 1.5rem; padding: 0.5rem 0; }
    fieldset { display: flex; align-items: center; gap: 0.5rem; min-width: 0; margin: 0; padding: 0; border: 0; }
    legend { margin-bottom: 0.3rem; padding: 0; color: var(--apagado); }
    fieldset > input, app-campo-valor { flex: 1; min-width: 0; }
    span { color: var(--apagado); }
  `,
})
export class FiltrosOrdens {
  protected readonly filtro = inject(FiltroOrdens);
  protected readonly f = this.filtro.atual;
  protected readonly entregas = OPCOES_ENTREGA;
  protected readonly andamentos = OPCOES_ANDAMENTO;
  protected readonly sequencias = OPCOES_SEQUENCIA;
  protected readonly ligados = computed(() => contarFiltros(this.f()));
  /** Só na abertura da tela: depois, quem abre e fecha é a pessoa. */
  protected readonly abertos = contarFiltros(this.f()).outros > 0;

  protected numero(evento: Event) {
    return Math.max(0, Math.floor((evento.target as HTMLInputElement).valueAsNumber) || 0);
  }
}
