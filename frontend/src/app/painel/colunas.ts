import { Component, computed, input, signal } from '@angular/core';
import { Ponto } from './periodos';

/** Arredonda o topo do eixo para um número limpo, sempre divisível nas 4 linhas de grade. */
function topoDoEixo(maximo: number, unidade: number) {
  const alvo = Math.max(maximo / unidade, 4);
  const base = 10 ** Math.floor(Math.log10(alvo));
  const passo = [1, 2, 4, 6, 8, 10].find((m) => m * base >= alvo)! * base;
  return Math.ceil(passo / 4) * 4 * unidade;
}

/** Gráfico de colunas de uma medida ao longo do tempo. */
@Component({
  selector: 'app-colunas',
  template: `
    <figure>
      <figcaption>{{ titulo() }}</figcaption>
      <div class="area">
        <div class="eixo" aria-hidden="true">
          @for (t of marcas(); track t) { <span>{{ formatoEixo()(t) }}</span> }
        </div>
        <div class="rolagem">
          <div class="plano" [style.min-width.px]="colunas().length * 14">
            @for (c of colunas(); track c.ponto.inicio; let i = $index) {
              <div class="faixa" tabindex="0" role="img" [attr.aria-label]="c.ponto.rotulo + ': ' + c.texto"
                (pointerenter)="ativa.set(i)" (pointerleave)="ativa.set(null)" (focus)="ativa.set(i)" (blur)="ativa.set(null)">
                <div class="barra" [style.height.%]="c.altura"></div>
                @if (c.rotular) { <span class="data">{{ c.ponto.curto }}</span> }
                @if (ativa() === i) {
                  <div class="balao" [class.direita]="i > colunas().length / 2" [style.bottom.%]="c.altura"><strong>{{ c.texto }}</strong>{{ c.ponto.rotulo }}</div>
                }
              </div>
            }
          </div>
        </div>
      </div>
    </figure>
  `,
  styles: `
    figure { margin: 0; }
    figcaption { margin-bottom: -1.5rem; font-weight: 600; }
    .area { display: flex; gap: 0.6rem; }
    .eixo { display: flex; flex-direction: column; justify-content: space-between; height: 12rem; margin-top: 3.6rem; color: var(--apagado); font-size: 0.9rem; text-align: right; }
    .eixo span { height: 0; line-height: 0; white-space: nowrap; }
    .rolagem { flex: 1; min-width: 0; padding: 3.6rem 1rem 1.8rem; overflow-x: auto; overflow-y: hidden; }
    .plano {
      display: flex; height: 12rem; border-bottom: 1px solid var(--borda);
      background: repeating-linear-gradient(to bottom, var(--grade) 0 1px, transparent 1px 25%);
    }
    .faixa { position: relative; display: flex; flex: 1; align-items: end; justify-content: center; min-width: 0; height: 100%; }
    .faixa:hover, .faixa:focus-visible { background: rgb(255 255 255 / 0.04); }
    .barra { width: calc(100% - 2px); max-width: 24px; background: var(--grafico); border-radius: 4px 4px 0 0; }
    .faixa:hover .barra, .faixa:focus-visible .barra { filter: brightness(1.2); }
    .data { position: absolute; top: calc(100% + 0.3rem); left: 50%; translate: -50%; color: var(--apagado); font-size: 0.9rem; white-space: nowrap; }
    .balao {
      position: absolute; z-index: 2; left: 50%; max-height: 3.4rem; margin-bottom: 0.3rem; padding: 0.35rem 0.6rem; font-size: 0.95rem; line-height: 1.3;
      white-space: nowrap; background: var(--fundo); border: 1px solid var(--borda); border-radius: 4px; pointer-events: none;
    }
    .balao.direita { left: auto; right: 50%; }
    .balao strong { display: block; }
  `,
})
export class Colunas {
  readonly titulo = input.required<string>();
  readonly pontos = input.required<Ponto[]>();
  readonly medida = input.required<'quantidade' | 'valor'>();
  readonly formato = input.required<(n: number) => string>();
  readonly formatoEixo = input.required<(n: number) => string>();
  /** Menor unidade do eixo: 1 item, ou 100 centavos. */
  readonly unidade = input(1);
  protected readonly ativa = signal<number | null>(null);

  private readonly topo = computed(() => topoDoEixo(Math.max(0, ...this.pontos().map((p) => p[this.medida()])), this.unidade()));
  protected readonly marcas = computed(() => [4, 3, 2, 1, 0].map((n) => (this.topo() * n) / 4));
  protected readonly colunas = computed(() => {
    const pontos = this.pontos();
    const intervalo = Math.ceil(pontos.length / 10);
    return pontos.map((ponto, i) => ({
      ponto,
      texto: this.formato()(ponto[this.medida()]),
      altura: (ponto[this.medida()] / this.topo()) * 100,
      rotular: i % intervalo === 0,
    }));
  });
}
