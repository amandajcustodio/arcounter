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
        <a routerLink="/painel" routerLinkActive="ativo">Dashboard</a>
        <a routerLink="/ordens" routerLinkActive="ativo">Ordens de serviço</a>
        <a routerLink="/itens" routerLinkActive="ativo">Itens</a>
        <a routerLink="/attachments" routerLinkActive="ativo">Attachments</a>
      </nav>
    </header>
    <main><router-outlet /></main>
    <footer class="creditos">
      Dados e imagens de ARC Raiders: <a href="https://metaforge.app/arc-raiders">MetaForge</a>,
      <a href="https://arctracker.io">ArcTracker</a> e <a href="https://arcraiders.wiki">ARC Raiders Wiki</a>.
      O jogo e as imagens são © Embark Studios AB, sem vínculo com este sistema.
    </footer>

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
