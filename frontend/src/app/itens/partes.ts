import { DecimalPipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { Parte } from '../modelos';
import { FotoItem } from './foto-item';

/** Materiais de um item, só para consulta: não há como marcar um material como concluído. */
@Component({
  selector: 'app-partes',
  imports: [FotoItem, DecimalPipe],
  template: `
    @for (p of doTotal(); track $index) {
      <section>
        @if (partes().length > 1 || p.rendimento > 1) {
          <h4>
            {{ p.tipo === 'item' ? p.nome : p.tipo === 'attachment' ? 'Attachment: ' + p.nome : 'Upgrade: ' + p.nome }}
            @if (p.rendimento > 1) { <span class="apagado">cada fabricação rende {{ p.rendimento }}</span> }
          </h4>
        }
        <ul>
          @for (m of p.materiais; track $index) {
            <li>
              <app-foto-item [foto]="m.foto" [nome]="m.nome" [enquadramento]="m.enquadramento" />
              <strong>{{ m.quantidade | number }}x</strong> {{ m.nome }}
            </li>
          } @empty {
            <li class="apagado">As fontes não informam uma receita de fabricação. Você pode definir uma ao editar o item.</li>
          }
        </ul>
      </section>
    }
  `,
  styles: `
    section + section { margin-top: 0.75rem; }
    h4 { margin-bottom: 0.25rem; font-size: 1rem; font-weight: 600; }
    h4 span { font-weight: 400; margin-left: 0.5rem; }
    li { display: flex; align-items: center; gap: 0.5rem; padding: 0.2rem 0; }
    app-foto-item { width: 1.9rem; }
    strong { min-width: 2.5rem; text-align: right; }
  `,
})
export class Partes {
  readonly partes = input.required<Parte[]>();
  /** Unidades a fabricar. Sem ela, mostra o que uma fabricação gasta. */
  readonly unidades = input<number | null>(null);

  protected readonly doTotal = computed(() =>
    this.partes().map((p) => {
      const vezes = Math.ceil((this.unidades() ?? 1) / p.rendimento);
      return { ...p, materiais: p.materiais.map((m) => ({ ...m, quantidade: m.quantidade * vezes })) };
    }),
  );
}
