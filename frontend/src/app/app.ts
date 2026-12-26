import { Component, ElementRef, effect, inject, viewChild } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Avisos } from './avisos';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <header class="topo">
      <a routerLink="/ordens" class="marca">ARCounter</a>
      <nav>
        <a routerLink="/ordens" routerLinkActive="ativo">Ordens de serviço</a>
        <a routerLink="/itens" routerLinkActive="ativo">Itens</a>
      </nav>
    </header>
    <main><router-outlet /></main>

    <div class="aviso-area" role="status">
      @if (avisos.mensagem(); as m) {
        <p class="aviso" [class.erro]="m.erro">{{ m.texto }}</p>
      }
    </div>

    <dialog #dialogo class="confirmacao" (close)="avisos.pergunta()?.responder(false)">
      @if (avisos.pergunta(); as p) {
        <h2>{{ p.titulo }}</h2>
        <p>{{ p.detalhe }}</p>
        <div class="acoes">
          <button type="button" class="botao" (click)="p.responder(false)">Cancelar</button>
          <button type="button" class="botao perigo" (click)="p.responder(true)">{{ p.acao }}</button>
        </div>
      }
    </dialog>
  `,
})
export class App {
  protected readonly avisos = inject(Avisos);
  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');

  constructor() {
    effect(() => {
      const elemento = this.dialogo().nativeElement;
      if (this.avisos.pergunta()) {
        if (!elemento.open) elemento.showModal();
      } else {
        elemento.close();
      }
    });
  }
}
