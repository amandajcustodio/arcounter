import { Component, ElementRef, input, signal, viewChild } from '@angular/core';
import { Icone } from './icone';

let contador = 0;

/** Botão "⋯" com as ações menos usadas. Coloque botões com role="menuitem" dentro dele. */
@Component({
  selector: 'app-menu',
  imports: [Icone],
  template: `
    <button #gatilho type="button" class="botao so-icone" aria-haspopup="menu" [attr.aria-label]="rotulo()"
      [attr.aria-expanded]="aberto()" [attr.popovertarget]="id"><app-icone nome="mais" /></button>
    <div #painel popover="auto" role="menu" [id]="id" (beforetoggle)="posicionar($event)" (toggle)="aoAlternar($event)"
      (click)="painel.hidePopover()" (keydown)="tecla($event)"><ng-content /></div>
  `,
  styles: `
    :host { display: block; }
    div {
      position: fixed; inset: auto; min-width: 12rem; margin: 0; padding: 0.35rem; color: var(--texto); background: var(--painel-alto);
      border: 1px solid var(--borda); border-radius: var(--raio); box-shadow: var(--sombra);
    }
  `,
})
export class Menu {
  readonly rotulo = input('Mais ações');
  protected readonly id = `menu-${++contador}`;
  protected readonly aberto = signal(false);
  private readonly gatilho = viewChild.required<ElementRef<HTMLElement>>('gatilho');
  private readonly painel = viewChild.required<ElementRef<HTMLElement>>('painel');

  protected posicionar(evento: Event) {
    if ((evento as ToggleEvent).newState !== 'open') return;
    const { bottom, top, right } = this.gatilho().nativeElement.getBoundingClientRect();
    const estilo = this.painel().nativeElement.style;
    const acima = bottom + 180 > window.innerHeight;
    estilo.right = `${Math.max(8, document.documentElement.clientWidth - right)}px`;
    estilo.top = acima ? 'auto' : `${bottom + 4}px`;
    estilo.bottom = acima ? `${window.innerHeight - top + 4}px` : 'auto';
  }

  protected aoAlternar(evento: Event) {
    this.aberto.set((evento as ToggleEvent).newState === 'open');
    if (this.aberto()) this.opcoes()[0]?.focus();
  }

  protected tecla(evento: KeyboardEvent) {
    const passo = { ArrowDown: 1, ArrowUp: -1 }[evento.key];
    if (!passo) return;
    evento.preventDefault();
    const opcoes = this.opcoes();
    opcoes.at((opcoes.indexOf(document.activeElement as HTMLElement) + passo) % opcoes.length)?.focus();
  }

  private opcoes() {
    return [...this.painel().nativeElement.querySelectorAll<HTMLElement>('[role=menuitem]')];
  }
}
