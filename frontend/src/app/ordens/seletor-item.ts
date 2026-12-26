import { Component, computed, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Item, NovaLinha } from '../modelos';

/** Escolhe um item do cadastro e a quantidade, para incluir em uma ordem. */
@Component({
  selector: 'app-seletor-item',
  imports: [RouterLink],
  template: `
    @if (disponiveis().length) {
      <form class="seletor" (submit)="$event.preventDefault(); enviar()">
        <div>
          <label for="seletor-item">Item</label>
          <select id="seletor-item" required (change)="itemId.set(+$any($event.target).value)">
            <option value="" [selected]="!itemId()">Escolha um item</option>
            @for (i of disponiveis(); track i.id) {
              <option [value]="i.id" [selected]="i.id === itemId()">{{ i.nome }} ({{ i.categoria }})</option>
            }
          </select>
        </div>
        <div>
          <label for="seletor-quantidade">Quantidade</label>
          <input id="seletor-quantidade" type="number" required min="1" step="1" [value]="quantidade()"
            (input)="quantidade.set($any($event.target).valueAsNumber)" />
        </div>
        <button type="submit" class="botao">Adicionar item</button>
      </form>
    } @else if (itens().length) {
      <p class="apagado">Todos os itens do cadastro já estão nesta ordem.</p>
    } @else {
      <p class="apagado">Não há itens no cadastro. <a routerLink="/itens">Cadastrar itens</a></p>
    }
  `,
})
export class SeletorItem {
  readonly itens = input.required<Item[]>();
  readonly usados = input.required<number[]>();
  readonly adicionar = output<NovaLinha>();

  protected readonly itemId = signal(0);
  protected readonly quantidade = signal(1);
  protected readonly disponiveis = computed(() =>
    this.itens().filter((i) => !this.usados().includes(i.id)),
  );

  /** Envia a escolha atual, se houver uma válida. */
  enviar() {
    const linha = { itemId: this.itemId(), quantidade: this.quantidade() };
    if (!linha.itemId || !Number.isInteger(linha.quantidade) || linha.quantidade < 1) return;
    this.itemId.set(0);
    this.quantidade.set(1);
    this.adicionar.emit(linha);
  }
}
