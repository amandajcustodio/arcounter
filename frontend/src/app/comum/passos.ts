import { Component, input, output } from '@angular/core';

/** Quantidade com − e +. Também aceita digitar; fora dos limites, vai para o mais próximo. */
@Component({
  selector: 'app-passos',
  template: `
    <button type="button" aria-label="Um a menos" [disabled]="desativado() || valor() <= min()" (click)="mudou.emit(valor() - 1)">−</button>
    <input #campo type="number" inputmode="numeric" step="1" [id]="idCampo()" [min]="min()" [max]="max()" [value]="valor()"
      [disabled]="desativado()" [attr.aria-label]="rotulo() || null" (change)="digitar(campo)" (focus)="campo.select()" />
    <button type="button" aria-label="Um a mais" [disabled]="desativado() || valor() >= max()" (click)="mudou.emit(valor() + 1)">+</button>
  `,
  styles: `
    :host { display: inline-flex; width: max-content; background: var(--campo); border: 1px solid var(--borda); border-radius: var(--raio); }
    :host(:focus-within) { border-color: var(--ciano); }
    button, input { min-height: 2.5rem; font: 600 1rem 'Barlow', sans-serif; color: var(--texto); background: none; border: 0; }
    button { width: 2.5rem; font-size: 1.25rem; cursor: pointer; border-radius: var(--raio); }
    button:hover:not(:disabled) { background: var(--realce); }
    button:disabled { color: var(--borda-forte); cursor: default; }
    input { width: 3.25rem; padding: 0; text-align: center; appearance: textfield; outline-offset: -2px; }
    input::-webkit-inner-spin-button { appearance: none; }
  `,
})
export class Passos {
  readonly valor = input.required<number>();
  readonly min = input(1);
  readonly max = input(1_000_000);
  readonly rotulo = input('');
  readonly idCampo = input('');
  readonly desativado = input(false);
  readonly mudou = output<number>();

  protected digitar(campo: HTMLInputElement) {
    const digitado = Math.round(campo.valueAsNumber);
    const novo = Number.isFinite(digitado) ? Math.max(this.min(), Math.min(this.max(), digitado)) : this.valor();
    campo.value = String(novo);
    if (novo !== this.valor()) this.mudou.emit(novo);
  }
}
