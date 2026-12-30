import { Component, computed, input } from '@angular/core';

const TRACOS = {
  ordens: 'M9 4h6v3H9zM9 5H6v15h12V5h-3M9 12h6M9 16h4',
  catalogo: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  clientes: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 20c0-3.5 3.5-5.5 8-5.5s8 2 8 5.5',
  painel: 'M4 20h16M7 20v-6M12 20V6M17 20v-9',
  mais: 'M5 12h.01M12 12h.01M19 12h.01',
  arrastar: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  antes: 'M19 12H5M11 6l-6 6 6 6',
  depois: 'M5 12h14M13 6l6 6-6 6',
  cima: 'M12 19V5M6 11l6-6 6 6',
  baixo: 'M12 5v14M6 13l6 6 6-6',
  duplicar: 'M9 9h11v11H9zM15 9V4H4v11h5',
  adicionar: 'M12 5v14M5 12h14',
  voltar: 'M15 5l-7 7 7 7',
  editar: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  excluir: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  entregar: 'M3 7h11v9H3zM14 10h4l3 3v3h-7zM7 19a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM17 19a1.5 1.5 0 100-3 1.5 1.5 0 000 3z',
  fabricar: 'M14 6l4 4M12 8l4 4-8 8-4-4zM13 3l8 8',
  calendario: 'M5 6h14v14H5zM5 10h14M9 4v4M15 4v4',
  ocultar: 'M4 4l16 16M10 6.3A9 9 0 0112 6c5 0 8 4 9 6a15 15 0 01-2.6 3.4M6.5 7.8A14 14 0 003 12c1 2 4 6 9 6a9 9 0 003.8-.8M10 10.2a2.6 2.6 0 003.7 3.7',
  mostrar: 'M3 12c1-2 4-6 9-6s8 4 9 6c-1 2-4 6-9 6s-8-4-9-6zM12 14.6a2.6 2.6 0 100-5.2 2.6 2.6 0 000 5.2z',
  imprimir: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z',
  backup: 'M4 5h16v4H4zM5 9v10h14V9M10 13h4',
  contas: 'M7 8h10a4 4 0 014 4v2a3 3 0 01-5.4 1.8L15 15H9l-.6.8A3 3 0 013 14v-2a4 4 0 014-4zM8 10.5v3M6.5 12h3M16 12h.01',
  acesso: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3M12 14.5v2',
  pagamento: 'M3 6h18v12H3zM12 14.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM6 12h.01M18 12h.01',
  fechar: 'M6 6l12 12M18 6L6 18',
  sincronizar: 'M20 11a8 8 0 00-14-4L4 9M4 4v5h5M4 13a8 8 0 0014 4l2-2M20 20v-5h-5',
};
export type NomeIcone = keyof typeof TRACOS;

@Component({
  selector: 'app-icone',
  template: `<svg [class.pontos]="nome() === 'mais' || nome() === 'arrastar'" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="traco()" /></svg>`,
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
