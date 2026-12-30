import { Component, ElementRef, computed, input, output, signal, viewChild } from '@angular/core';
import { FotoItem } from '../itens/foto-item';
import { Enquadramento, normalizar } from '../modelos';

export interface Opcao<T = string | number> {
  valor: T;
  rotulo: string;
  detalhe?: string;
  /** As opções devem chegar já ordenadas por grupo. */
  grupo?: string;
  /** Texto extra que também encontra a opção na busca. */
  busca?: string;
  foto?: string | null;
  enquadramento?: Enquadramento | null;
}

const MAXIMO_VISIVEL = 80;
let contador = 0;

/** Lista de seleção do sistema: com grupos, imagens, teclado e busca quando há muitas opções. */
@Component({
  selector: 'app-seletor',
  imports: [FotoItem],
  template: `
    <button #gatilho type="button" class="gatilho" role="combobox" aria-haspopup="listbox" [id]="idCampo()"
      [attr.aria-expanded]="aberto()" [attr.aria-controls]="idLista" [attr.aria-label]="rotulo() ? rotulo() + ': ' + texto() : null"
      [disabled]="desativado()" (click)="alternar()" (keydown)="teclaNoGatilho($event)">
      @if (escolhida()?.foto) {
        <app-foto-item [foto]="escolhida()!.foto!" [nome]="escolhida()!.rotulo" [enquadramento]="escolhida()!.enquadramento ?? null" />
      }
      <span class="texto" [class.vazio-texto]="!escolhida()">{{ texto() }}</span>
      <span class="seta" aria-hidden="true"></span>
    </button>

    <div #painel popover="auto" class="painel" [class.grande]="grande()" (toggle)="aoAlternar($event)">
      @if (aberto()) {
        @if (temBusca()) {
          <input #campo type="search" autocomplete="off" [placeholder]="permiteNovo() ? 'Buscar ou digitar uma nova' : 'Buscar'"
            aria-label="Buscar opção" [attr.aria-controls]="idLista" [attr.aria-activedescendant]="idLista + '-' + ativa()"
            [value]="termo()" (input)="buscar(campo.value)" (keydown)="tecla($event)" />
        }
        <ul role="listbox" [id]="idLista" tabindex="-1" (keydown)="tecla($event)">
          @for (o of visiveis(); track o.valor; let i = $index) {
            @if (o.grupo && o.grupo !== visiveis()[i - 1]?.grupo) {
              <li class="grupo" role="presentation">{{ o.grupo }}</li>
            }
            <li role="option" [id]="idLista + '-' + i" [attr.aria-selected]="o.valor === valor()" [class.ativa]="i === ativa()"
              (click)="escolher(o)" (pointermove)="ativa.set(i)">
              @if (o.foto !== undefined) {
                <app-foto-item [foto]="o.foto" [nome]="o.rotulo" [enquadramento]="o.enquadramento ?? null" />
              }
              <span class="texto">{{ o.rotulo }}
                @if (o.detalhe) { <small>{{ o.detalhe }}</small> }
              </span>
            </li>
          } @empty {
            <li class="grupo">Nada encontrado.</li>
          }
          @if (filtradas().length > visiveis().length) {
            <li class="grupo">Mais {{ filtradas().length - visiveis().length }}. Digite para refinar a busca.</li>
          }
        </ul>
      }
    </div>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .gatilho {
      display: flex; align-items: center; gap: 0.6rem; width: 100%; min-height: 2.6rem; padding: 0 0.75rem;
      font: inherit; color: var(--texto); text-align: left; background: var(--campo);
      border: 1px solid var(--borda); border-radius: var(--raio); cursor: pointer;
    }
    .gatilho:hover { border-color: var(--borda-forte); }
    .gatilho:disabled { opacity: 0.6; cursor: default; }
    .gatilho app-foto-item { width: 1.75rem; }
    .texto { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .vazio-texto { color: var(--apagado); }
    .seta { width: 0.5rem; height: 0.5rem; margin-top: -0.25rem; border: solid var(--apagado); border-width: 0 2px 2px 0; rotate: 45deg; }
    .painel {
      position: fixed; margin: 0; padding: 0.5rem; color: var(--texto); background: var(--painel-alto);
      border: 1px solid var(--borda); border-radius: var(--raio); box-shadow: var(--sombra);
    }
    .painel input { margin-bottom: 0.5rem; }
    ul { max-height: 18rem; margin: 0; padding: 0; overflow-y: auto; list-style: none; outline: none; }
    li { display: flex; align-items: center; gap: 0.6rem; padding: 0.45rem 0.6rem; border-radius: 4px; cursor: pointer; }
    li app-foto-item { width: 2.25rem; }
    li .texto { white-space: normal; overflow-wrap: anywhere; }
    .grande ul { max-height: min(26rem, 60dvh); }
    .grande li { gap: 0.9rem; font-size: 1.15rem; font-weight: 600; }
    .grande li app-foto-item { flex: none; width: 4rem; }
    li.ativa { background: var(--realce); }
    li[aria-selected='true'] { box-shadow: inset 3px 0 var(--amarelo); }
    li.grupo { padding-block: 0.6rem 0.2rem; color: var(--apagado); font-size: 0.9rem; cursor: default; }
    small { display: block; font-size: 0.9rem; color: var(--apagado); }
  `,
})
export class Seletor<T extends string | number = string | number> {
  readonly opcoes = input.required<Opcao<T>[]>();
  readonly valor = input.required<T | null>();
  readonly vazio = input('Escolha uma opção');
  readonly rotulo = input('');
  readonly idCampo = input('');
  readonly desativado = input(false);
  /** Imagem e nome maiores, para escolher pela foto. */
  readonly grande = input(false);
  /** Aceita um texto que não está na lista. */
  readonly permiteNovo = input(false);
  readonly mudou = output<T>();

  protected readonly idLista = `lista-${++contador}`;
  protected readonly aberto = signal(false);
  protected readonly termo = signal('');
  protected readonly ativa = signal(0);
  private readonly gatilho = viewChild.required<ElementRef<HTMLButtonElement>>('gatilho');
  private readonly painel = viewChild.required<ElementRef<HTMLElement>>('painel');

  protected readonly escolhida = computed(() => this.opcoes().find((o) => o.valor === this.valor()));
  protected readonly texto = computed(() => {
    const valor = this.valor();
    return this.escolhida()?.rotulo ?? (this.permiteNovo() && valor ? String(valor) : this.vazio());
  });
  protected readonly temBusca = computed(() => this.permiteNovo() || this.opcoes().length > 8);
  protected readonly filtradas = computed(() => {
    const termo = normalizar(this.termo().trim());
    if (!termo) return this.opcoes();
    const palavras = termo.split(/\s+/);
    const achadas = this.opcoes().filter((o) => {
      const alvo = normalizar(`${o.rotulo} ${o.detalhe ?? ''} ${o.grupo ?? ''} ${o.busca ?? ''}`);
      return palavras.every((p) => alvo.includes(p));
    });
    if (!this.permiteNovo() || this.opcoes().some((o) => normalizar(o.rotulo) === termo)) return achadas;
    const novo = this.termo().trim();
    return [...achadas, { valor: novo as T, rotulo: `Usar "${novo}"` }];
  });
  protected readonly visiveis = computed(() => this.filtradas().slice(0, MAXIMO_VISIVEL));

  protected alternar() {
    if (this.aberto()) this.fechar();
    else this.abrir();
  }

  private abrir() {
    this.termo.set('');
    this.ativa.set(Math.max(0, this.visiveis().findIndex((o) => o.valor === this.valor())));
    this.aberto.set(true);
    const painel = this.painel().nativeElement;
    painel.showPopover();
    // O conteúdo só existe depois que a tela é atualizada.
    setTimeout(() => {
      this.posicionar();
      painel.querySelector<HTMLElement>('input, ul')?.focus();
      this.mostrarAtiva();
    });
  }

  private posicionar() {
    const painel = this.painel().nativeElement;
    const { left, top, bottom, width } = this.gatilho().nativeElement.getBoundingClientRect();
    const largura = Math.min(Math.max(width, 240), window.innerWidth - 16);
    painel.style.width = `${largura}px`;
    painel.style.left = `${Math.max(8, Math.min(left, window.innerWidth - largura - 8))}px`;
    const altura = painel.offsetHeight;
    const cabeAbaixo = bottom + 4 + altura <= window.innerHeight - 8;
    painel.style.top = `${cabeAbaixo ? bottom + 4 : Math.max(8, top - 4 - altura)}px`;
  }

  private fechar() {
    this.painel().nativeElement.hidePopover();
    this.gatilho().nativeElement.focus();
  }

  protected aoAlternar(evento: Event) {
    if ((evento as ToggleEvent).newState === 'closed') this.aberto.set(false);
  }

  protected buscar(termo: string) {
    this.termo.set(termo);
    this.ativa.set(0);
  }

  protected escolher(opcao: Opcao<T>) {
    this.fechar();
    if (opcao.valor !== this.valor()) this.mudou.emit(opcao.valor);
  }

  protected teclaNoGatilho(evento: KeyboardEvent) {
    if (!this.aberto() && ['ArrowDown', 'ArrowUp'].includes(evento.key)) {
      evento.preventDefault();
      this.abrir();
    }
  }

  protected tecla(evento: KeyboardEvent) {
    const ultima = this.visiveis().length - 1;
    const ir = (i: number) => {
      this.ativa.set(Math.max(0, Math.min(ultima, i)));
      setTimeout(() => this.mostrarAtiva());
    };
    if (evento.key === 'ArrowDown') ir(this.ativa() + 1);
    else if (evento.key === 'ArrowUp') ir(this.ativa() - 1);
    else if (evento.key === 'PageDown') ir(this.ativa() + 8);
    else if (evento.key === 'PageUp') ir(this.ativa() - 8);
    else if (evento.key === 'Tab') return this.fechar();
    else if (evento.key === 'Escape') this.fechar();
    else if (evento.key === 'Enter') {
      const opcao = this.visiveis()[this.ativa()];
      if (opcao) this.escolher(opcao);
    } else return;
    evento.preventDefault();
    evento.stopPropagation();
  }

  private mostrarAtiva() {
    this.painel().nativeElement.querySelector('.ativa')?.scrollIntoView({ block: 'nearest' });
  }
}
