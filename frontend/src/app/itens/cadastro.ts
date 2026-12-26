import { Injectable, inject, signal } from '@angular/core';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Catalogo, Item } from '../modelos';

/** Itens e catálogo do jogo, compartilhados pelas telas para não baixar a lista a cada troca. */
@Injectable({ providedIn: 'root' })
export class Cadastro {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);
  readonly itens = signal<Item[] | null>(null);
  readonly catalogo = signal<Catalogo | null>(null);

  async carregar() {
    const resposta = await this.avisos.tentar(Promise.all([this.api.listarItens(), this.api.catalogo()]));
    if (!resposta) return;
    const [itens, catalogo] = resposta.valor;
    this.catalogo.set(catalogo);
    this.itens.set(itens);
  }

  guardar(item: Item) {
    this.itens.update((lista) =>
      [...(lista ?? []).filter((i) => i.id !== item.id), item].sort((a, b) =>
        a.nome.toLowerCase().localeCompare(b.nome.toLowerCase()),
      ),
    );
  }

  async definirPreco(item: Item, valor: number): Promise<boolean> {
    const resposta = await this.avisos.tentar(this.api.editarPreco(item.id, valor));
    if (resposta) this.guardar(resposta.valor);
    return !!resposta;
  }

  async definirPrecoUpgrade(arma: string, upgrade: string, valor: number): Promise<boolean> {
    const resposta = await this.avisos.tentar(this.api.editarUpgrade(arma, upgrade, valor));
    if (resposta) this.catalogo.set(resposta.valor);
    return !!resposta;
  }

  /** Pede confirmação, exclui e tira da lista. */
  async excluir(item: Item) {
    if (!(await this.avisos.confirmar(`Excluir ${item.nome}?`, 'O item sai do cadastro de vez.'))) return;
    if (await this.avisos.tentar(this.api.excluirItem(item.id))) {
      this.itens.update((lista) => (lista ?? []).filter((i) => i.id !== item.id));
      this.avisos.mostrar('Item excluído.');
    }
  }
}
