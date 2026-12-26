import { Component, ElementRef, effect, input, model, viewChild } from '@angular/core';
import { lerReais, paraCampo } from './reais';

/** Campo de dinheiro com vírgula decimal. O valor é em centavos; null enquanto o texto não for válido. */
@Component({
  selector: 'app-campo-valor',
  template: `
    <span aria-hidden="true">R$</span>
    <input #campo type="text" inputmode="decimal" autocomplete="off" placeholder="0,00" [id]="idCampo()"
      [attr.aria-label]="rotulo() || null" (input)="ler(campo)" (blur)="formatar(campo)" (change)="$event.stopPropagation()" />
  `,
  styles: `
    :host { position: relative; display: block; }
    span { position: absolute; inset: 0 auto 0 0.75rem; display: grid; place-items: center; color: var(--apagado); }
    input { padding-left: 2.5rem; }
  `,
})
export class CampoValor {
  readonly valor = model.required<number | null>();
  readonly idCampo = input('');
  readonly rotulo = input('');
  private readonly campo = viewChild.required<ElementRef<HTMLInputElement>>('campo');

  constructor() {
    effect(() => {
      const valor = this.valor();
      const campo = this.campo().nativeElement;
      // Não mexe no texto enquanto a pessoa digita o mesmo valor.
      if (valor !== null && lerReais(campo.value) !== valor) {
        campo.value = paraCampo(valor);
        campo.setCustomValidity('');
      }
    });
  }

  protected ler(campo: HTMLInputElement) {
    const valor = lerReais(campo.value);
    campo.setCustomValidity(valor === null ? 'Digite um valor em reais, como 150,50.' : '');
    this.valor.set(valor);
  }

  protected formatar(campo: HTMLInputElement) {
    const valor = lerReais(campo.value);
    if (valor !== null) campo.value = paraCampo(valor);
  }
}
