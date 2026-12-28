import { Component, computed, input, signal } from '@angular/core';

export interface Fatia {
  id: string;
  nome: string;
  total: number;
  cor: string;
}

/** Partes de um total. A legenda com os nomes e os números fica com quem usa. */
@Component({
  selector: 'app-rosca',
  template: `
    <svg viewBox="0 0 100 100" role="img" [attr.aria-label]="descricao()">
      <circle class="trilho" cx="50" cy="50" r="41" />
      @for (a of arcos(); track a.id) {
        <circle class="fatia" cx="50" cy="50" r="41" pathLength="100" [class.fraca]="ativa() && ativa()?.id !== a.id" [style.stroke]="a.cor"
          [attr.stroke-dasharray]="a.tamanho + ' ' + (100 - a.tamanho)" [attr.stroke-dashoffset]="-a.inicio"
          (pointerenter)="ativa.set(a)" (pointerleave)="ativa.set(null)" />
      }
    </svg>
    <p aria-hidden="true">
      @if (ativa(); as a) { <strong>{{ a.parte }}%</strong><span>{{ a.nome }}</span> } @else { <strong>{{ centro() }}</strong><span>{{ rotulo() }}</span> }
    </p>
  `,
  styles: `
    :host { position: relative; display: grid; place-items: center; flex: none; width: 11rem; aspect-ratio: 1; }
    svg { width: 100%; transform: rotate(-90deg); }
    circle { fill: none; stroke-width: 14; }
    .trilho { stroke: var(--grade); }
    .fatia { transition: opacity 0.15s; }
    .fraca { opacity: 0.4; }
    p { position: absolute; width: 7rem; line-height: 1.2; text-align: center; pointer-events: none; }
    strong { display: block; font: 600 1.9rem/1.1 var(--titulo); }
    span { color: var(--apagado); font-size: 0.95rem; }
  `,
})
export class Rosca {
  readonly fatias = input.required<Fatia[]>();
  /** Quanto vale a volta inteira. Se for mais do que a soma das fatias, o resto fica vazio. */
  readonly total = input.required<number>();
  readonly centro = input.required<string>();
  readonly rotulo = input('');

  protected readonly arcos = computed(() => {
    const visiveis = this.fatias().filter((f) => f.total > 0);
    // Um respiro entre as fatias; com uma só, não há de quem separar.
    const vao = visiveis.length > 1 ? 0.8 : 0;
    let inicio = 0;
    return visiveis.map((f) => {
      const parte = (f.total / (this.total() || 1)) * 100;
      const arco = { ...f, inicio, tamanho: Math.max(parte - vao, 0.4), parte: Math.round(parte) };
      inicio += parte;
      return arco;
    });
  });
  protected readonly ativa = signal<{ id: string; nome: string; parte: number } | null>(null);
  protected readonly descricao = computed(() => this.arcos().map((a) => `${a.nome}: ${a.parte}%`).join(', ') || 'Nada a mostrar');
}
