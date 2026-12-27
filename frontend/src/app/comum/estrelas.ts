import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, output, signal } from '@angular/core';

/** Avaliação de meia em meia estrela. Com "editavel", acompanha o mouse e é definida no clique; sem, só mostra. */
@Component({
  selector: 'app-estrelas',
  template: `
    @if (editavel()) {
      <div class="faixa" role="slider" tabindex="0" aria-label="Avaliação" aria-valuemin="0" aria-valuemax="5" [attr.aria-valuenow]="valor() ?? 0"
        [attr.aria-valuetext]="texto()" (pointermove)="previa.set(naPosicao($event))" (pointerleave)="previa.set(null)"
        (click)="definir(naPosicao($event))" (keydown)="tecla($event)">
        <ng-container [ngTemplateOutlet]="desenho" />
      </div>
      @if (valor()) { <button type="button" class="link" (click)="mudou.emit(null)">Tirar avaliação</button> }
    } @else {
      <div class="faixa" role="img" [attr.aria-label]="'Avaliação: ' + texto()"><ng-container [ngTemplateOutlet]="desenho" /></div>
    }
    <ng-template #desenho>
      <svg viewBox="0 0 120 24" aria-hidden="true"><path [attr.d]="traco" /></svg>
      <svg class="cheias" viewBox="0 0 120 24" aria-hidden="true" [style.clip-path]="'inset(0 ' + (100 - mostrada() * 20) + '% 0 0)'"><path [attr.d]="traco" /></svg>
    </ng-template>
  `,
  imports: [NgTemplateOutlet],
  styles: `
    :host { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 0.25rem 1rem; --altura: 1.35rem; }
    .faixa { position: relative; flex: none; width: calc(var(--altura) * 5); height: var(--altura); }
    .faixa[role='slider'] { --altura: 2.75rem; cursor: pointer; touch-action: manipulation; }
    svg { position: absolute; inset: 0; width: 100%; height: 100%; fill: var(--realce); stroke: var(--borda-forte); stroke-linejoin: round; pointer-events: none; }
    .cheias { fill: var(--amarelo); stroke: var(--amarelo); }
  `,
})
export class Estrelas {
  readonly valor = input.required<number | null>();
  readonly editavel = input(false);
  readonly mudou = output<number | null>();

  protected readonly previa = signal<number | null>(null);
  protected readonly mostrada = computed(() => this.previa() ?? this.valor() ?? 0);
  protected readonly texto = computed(() => {
    const valor = this.valor();
    return valor ? `${String(valor).replace('.', ',')} de 5 estrelas` : 'sem avaliação';
  });
  /** Cinco estrelas lado a lado, cada uma em um quadrado de 24, para meia estrela ser exatamente a metade dele. */
  protected readonly traco = [0, 24, 48, 72, 96]
    .map((x) => `M${x + 12} 2.8l2.8 5.9 6.4.9-4.6 4.5 1.1 6.4-5.7-3-5.7 3 1.1-6.4-4.6-4.5 6.4-.9z`)
    .join('');

  protected naPosicao(evento: MouseEvent) {
    const { left, width } = (evento.currentTarget as HTMLElement).getBoundingClientRect();
    return Math.min(5, Math.max(0.5, Math.ceil(((evento.clientX - left) / width) * 10) / 2));
  }

  protected definir(nota: number) {
    this.previa.set(null);
    this.mudou.emit(nota);
  }

  protected tecla(evento: KeyboardEvent) {
    const passo = { ArrowRight: 0.5, ArrowUp: 0.5, ArrowLeft: -0.5, ArrowDown: -0.5 }[evento.key];
    if (!passo) return;
    evento.preventDefault();
    this.definir(Math.min(5, Math.max(0.5, (this.valor() ?? 0) + passo)));
  }
}
