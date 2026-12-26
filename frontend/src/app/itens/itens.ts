import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Opcao, Seletor } from '../comum/seletor';
import { CATEGORIAS, Item, normalizar } from '../modelos';
import { Cadastro } from './cadastro';
import { CartaoItem } from './cartao-item';
import { DetalheItem } from './detalhe-item';
import { FormItem } from './form-item';

@Component({
  selector: 'app-itens',
  imports: [DatePipe, DecimalPipe, Seletor, CartaoItem, DetalheItem, FormItem],
  templateUrl: './itens.html',
})
export class ItensPagina {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);
  protected readonly cadastro = inject(Cadastro);

  protected readonly passo = 60;
  protected readonly limite = signal(this.passo);
  protected readonly busca = signal('');
  protected readonly categoria = signal('');
  protected readonly subcategoria = signal('');
  protected readonly comValor = signal('');
  protected readonly detalhe = signal<Item | null>(null);
  /** Formulário aberto; item null = cadastro novo. */
  protected readonly formulario = signal<{ item: Item | null } | null>(null);
  protected readonly sincronizando = signal(false);

  protected readonly categorias: Opcao<string>[] = [
    { valor: '', rotulo: 'Todas as categorias' },
    ...CATEGORIAS.map((c) => ({ valor: c, rotulo: c })),
  ];
  protected readonly situacoesValor: Opcao<string>[] = [
    { valor: '', rotulo: 'Com e sem valor' },
    { valor: 'com', rotulo: 'Com valor definido' },
    { valor: 'sem', rotulo: 'Sem valor definido' },
  ];
  protected readonly subcategorias = computed<Opcao<string>[]>(() => {
    const itens = (this.cadastro.itens() ?? []).filter((i) => i.subcategoria && (!this.categoria() || i.categoria === this.categoria()));
    const grupos = Map.groupBy(itens, (i) => `${i.categoria}/${i.subcategoria}`);
    return [
      { valor: '', rotulo: 'Todas as subcategorias' },
      ...[...grupos.keys()].sort((a, b) => a.localeCompare(b)).map((chave) => {
        const [primeiro] = grupos.get(chave)!;
        return { valor: chave, rotulo: primeiro.subcategoria!, grupo: primeiro.categoria, detalhe: `${grupos.get(chave)!.length} itens` };
      }),
    ];
  });
  protected readonly filtrados = computed(() => {
    const palavras = normalizar(this.busca().trim()).split(/\s+/);
    const [categoria, subcategoria, valor] = [this.categoria(), this.subcategoria(), this.comValor()];
    return (this.cadastro.itens() ?? []).filter((i) => {
      const alvo = normalizar(`${i.nome} ${i.nomePt ?? ''}`);
      return (
        palavras.every((p) => alvo.includes(p)) &&
        (!categoria || i.categoria === categoria) &&
        (!subcategoria || `${i.categoria}/${i.subcategoria}` === subcategoria) &&
        (!valor || (valor === 'com') === i.valorVenda > 0)
      );
    });
  });
  protected readonly visiveis = computed(() => this.filtrados().slice(0, this.limite()));

  constructor() {
    this.cadastro.carregar();
  }

  protected trocarCategoria(categoria: string) {
    this.categoria.set(categoria);
    this.subcategoria.set('');
    this.limite.set(this.passo);
  }

  protected async sincronizar() {
    this.sincronizando.set(true);
    const resposta = await this.avisos.tentar(this.api.sincronizar());
    if (resposta) {
      const { novos } = resposta.valor;
      await this.cadastro.carregar();
      this.avisos.mostrar(novos ? `Cadastro sincronizado: ${novos} item(ns) novo(s).` : 'Cadastro sincronizado. Nenhum item novo.');
    }
    this.sincronizando.set(false);
  }
}
