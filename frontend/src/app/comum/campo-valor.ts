import { Component, ElementRef, effect, input, model, output, viewChild } from '@angular/core';
import { lerReais, paraCampo } from './reais';

/** Campo de dinheiro com vírgula decimal. O valor é em centavos; null enquanto o texto não for válido. */
@Component({
  selector: 'app-campo-valor',
  template: `
    <span aria-hidden="true">R$</span>
    <input #campo type="text" inputmode="decimal" autocomplete="off" [placeholder]="vazio() || '0,00'" [id]="idCampo()"
      [attr.aria-label]="rotulo() || null" (input)="ler(campo)" (change)="$event.stopPropagation(); confirmar(campo)" (focus)="campo.select()" />
  `,
  styles: `
    :host { position: relative; display: block; }
    span { position: absolute; inset: 0 auto 0 0.75rem; display: grid; place-items: center; color: var(--apagado); pointer-events: none; }
    input { padding-left: 2.5rem; font-weight: 600; }
    input::placeholder { font-weight: 400; }
  `,
})
export class CampoValor {
  readonly valor = model.required<number | null>();
  readonly idCampo = input('');
  readonly rotulo = input('');
  /** Texto do campo sem preço. Com ele, zero aparece em branco e apagar o campo vale zero. */
  readonly vazio = input('');
  /** Valor válido, ao sair do campo ou apertar Enter. */
  readonly confirmou = output<number>();
  private readonly campo = viewChild.required<ElementRef<HTMLInputElement>>('campo');

  constructor() {
    effect(() => {
      const valor = this.valor();
      const campo = this.campo().nativeElement;
      // Não mexe no texto enquanto a pessoa digita o mesmo valor.
      if (valor !== null && this.interpretar(campo.value) !== valor) {
        campo.value = this.escrever(valor);
        campo.setCustomValidity('');
      }
    });
  }

  protected ler(campo: HTMLInputElement) {
    const valor = this.interpretar(campo.value);
    campo.setCustomValidity(valor === null ? 'Digite um valor em reais, como 150,50, com até 4 casas decimais.' : '');
    this.valor.set(valor);
  }

  protected confirmar(campo: HTMLInputElement) {
    const valor = this.interpretar(campo.value);
    if (valor === null) return void campo.reportValidity();
    campo.value = this.escrever(valor);
    this.confirmou.emit(valor);
  }

  private interpretar(texto: string) {
    return this.vazio() && !texto.trim() ? 0 : lerReais(texto);
  }

  private escrever(valor: number) {
    return this.vazio() && !valor ? '' : paraCampo(valor);
  }
}
