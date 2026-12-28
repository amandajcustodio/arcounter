import { Component, ElementRef, effect, inject, viewChild } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Sessao } from './acesso/sessao';
import { Avisos } from './avisos';
import { Icone } from './comum/icone';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icone],
  template: `
    <header class="topo">
      <a routerLink="/painel" class="marca">ARCounter</a>
      @if (sessao.usuario(); as usuario) {
      <nav aria-label="Principal">
        <a routerLink="/painel" routerLinkActive="ativo"><app-icone nome="painel" />Dashboard</a>
        <a routerLink="/ordens" routerLinkActive="ativo"><app-icone nome="ordens" />Ordens</a>
        <a routerLink="/clientes" routerLinkActive="ativo"><app-icone nome="clientes" />Clientes</a>
        <a routerLink="/contas" routerLinkActive="ativo"><app-icone nome="contas" />Contas</a>
        <a routerLink="/itens" routerLinkActive="ativo"><app-icone nome="catalogo" />Catálogo</a>
      </nav>
      <a routerLink="/acesso" class="quem" [attr.aria-label]="'Acesso de ' + usuario"><app-icone nome="acesso" />{{ usuario }}</a>
      }
    </header>
    <main><router-outlet /></main>
    <footer class="creditos">
      Dados e imagens de ARC Raiders: <a href="https://metaforge.app/arc-raiders">MetaForge</a>,
      <a href="https://arctracker.io">ArcTracker</a> e <a href="https://arcraiders.wiki">ARC Raiders Wiki</a>.
      O jogo e as imagens são © Embark Studios AB, sem vínculo com este sistema.
    </footer>

    <div #area class="aviso-area" role="status" popover="manual">
      @if (avisos.mensagem(); as m) {
        <p class="aviso" [class.erro]="m.erro">{{ m.texto }}</p>
      }
    </div>

    <dialog #dialogo class="confirmacao" (close)="avisos.pergunta()?.responder(false)">
      @if (avisos.pergunta(); as p) {
        <h2>{{ p.titulo }}</h2>
        <p>{{ p.detalhe }}</p>
        <div class="acoes fim">
          <button type="button" class="botao" (click)="p.responder(false)">Cancelar</button>
          <button type="button" class="botao perigo" (click)="p.responder(true)">{{ p.acao }}</button>
        </div>
      }
    </dialog>
  `,
})
export class App {
  protected readonly sessao = inject(Sessao);
  protected readonly avisos = inject(Avisos);
  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');
  private readonly area = viewChild.required<ElementRef<HTMLElement>>('area');

  constructor() {
    effect(() => {
      // Reabrir põe o aviso acima de qualquer janela aberta.
      const area = this.area().nativeElement;
      area.hidePopover();
      if (this.avisos.mensagem()) area.showPopover();
    });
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
