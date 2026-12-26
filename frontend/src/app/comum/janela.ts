import { AfterViewInit, Component, ElementRef, input, output, viewChild } from '@angular/core';
import { Icone } from './icone';

/**
 * Janela modal. Abre ao ser criada; quem usa a remove da tela no evento "fechou".
 * Um elemento com a classe "rodape-janela" fica sempre visível embaixo.
 */
@Component({
  selector: 'app-janela',
  imports: [Icone],
  template: `
    <dialog #dialogo [class.larga]="larga()" [attr.aria-label]="titulo()" (close)="aoFechar($event)">
      <header>
        <h2>{{ titulo() }}</h2>
        <button type="button" class="botao so-icone" aria-label="Fechar" (click)="fechar()"><app-icone nome="fechar" /></button>
      </header>
      <div class="corpo"><ng-content /></div>
    </dialog>
  `,
})
export class Janela implements AfterViewInit {
  readonly titulo = input.required<string>();
  readonly larga = input(false);
  readonly fechou = output<void>();
  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');

  ngAfterViewInit() {
    this.dialogo().nativeElement.showModal();
  }

  fechar() {
    this.dialogo().nativeElement.close();
  }

  protected aoFechar(evento: Event) {
    if (evento.target === this.dialogo().nativeElement) this.fechou.emit();
  }
}
