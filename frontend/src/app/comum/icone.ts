import { Component, computed, input } from '@angular/core';

const TRACOS = {
  ordens: 'M9 4h6v3H9zM9 5H6v15h12V5h-3M9 12h6M9 16h4',
  catalogo: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  painel: 'M4 20h16M7 20v-6M12 20V6M17 20v-9',
  mais: 'M5 12h.01M12 12h.01M19 12h.01',
  adicionar: 'M12 5v14M5 12h14',
  voltar: 'M15 5l-7 7 7 7',
  editar: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  excluir: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  entregar: 'M3 7h11v9H3zM14 10h4l3 3v3h-7zM7 19a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM17 19a1.5 1.5 0 100-3 1.5 1.5 0 000 3z',
  fabricar: 'M14 6l4 4M12 8l4 4-8 8-4-4zM13 3l8 8',
  calendario: 'M5 6h14v14H5zM5 10h14M9 4v4M15 4v4',
  fechar: 'M6 6l12 12M18 6L6 18',
  sincronizar: 'M20 11a8 8 0 00-14-4L4 9M4 4v5h5M4 13a8 8 0 0014 4l2-2M20 20v-5h-5',
};
export type NomeIcone = keyof typeof TRACOS;

@Component({
  selector: 'app-icone',
  template: `<svg [class.pontos]="nome() === 'mais'" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="traco()" /></svg>`,
  styles: `
    :host { display: inline-grid; flex: none; width: 1.25rem; height: 1.25rem; }
    svg { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    .pontos { stroke-width: 3.2; }
  `,
})
export class Icone {
  readonly nome = input.required<NomeIcone>();
  protected readonly traco = computed(() => TRACOS[this.nome()]);
}
