import { Component, input, output } from '@angular/core';
import { ReaisPipe } from '../comum/reais';
import { AMPLIFICADA, Item, rotuloNivel } from '../modelos';
import { FotoItem } from './foto-item';

@Component({
  selector: 'app-cartao-item',
  imports: [FotoItem, ReaisPipe],
  template: `
    <button type="button" class="abrir" [attr.aria-label]="'Ver detalhes de ' + item().nome" (click)="ver.emit()">
      <app-foto-item [foto]="item().foto" [nome]="item().nome" [enquadramento]="item().enquadramento" />
    </button>
    <div>
      <p class="apagado">{{ item().categoria }}{{ item().subcategoria ? ' · ' + item().subcategoria : '' }}</p>
      <h2>{{ item().nome }}</h2>
      @if (item().nivel; as n) {
        <p>
          {{ nivel(n) }}
          @if (n === amplificada) { · {{ item().upgrades.length }} {{ item().upgrades.length === 1 ? 'upgrade' : 'upgrades' }} }
        </p>
      }
    </div>
    <p class="valor">
      @if (item().valorVenda) { {{ item().valorVenda | reais }} } @else { <small>Sem valor definido</small> }
    </p>
    <div class="acoes">
      <button type="button" class="botao" [attr.aria-label]="'Editar ' + item().nome" (click)="editar.emit()">Editar</button>
      <button type="button" class="botao texto-perigo" [attr.aria-label]="'Excluir ' + item().nome" (click)="excluir.emit()">Excluir</button>
    </div>
  `,
  host: { class: 'cartao item' },
})
export class CartaoItem {
  readonly item = input.required<Item>();
  readonly ver = output<void>();
  readonly editar = output<void>();
  readonly excluir = output<void>();
  protected readonly amplificada = AMPLIFICADA;
  protected readonly nivel = rotuloNivel;
}
