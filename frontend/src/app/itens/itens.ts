import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Icone } from '../comum/icone';
import { Opcao, Seletor } from '../comum/seletor';
import { Item, ROTULO_SLOT } from '../modelos';
import { Cadastro } from './cadastro';
import { CartaoItem } from './cartao-item';
import { DetalheItem } from './detalhe-item';
import { FormItem } from './form-item';
import { Upgrades } from './upgrades';
import { ABAS, Aba, abaComResultado, abaDe, montarEntradas } from './vitrine';

const PASSO = 60;

@Component({
  selector: 'app-itens',
  imports: [DatePipe, DecimalPipe, Seletor, Icone, CartaoItem, DetalheItem, FormItem, Upgrades],
  templateUrl: './itens.html',
})
export class ItensPagina {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);
  private readonly router = inject(Router);
  protected readonly cadastro = inject(Cadastro);

  /** Vem do endereço: /itens?aba=attachments */
  readonly aba = input<string>();

  protected readonly limite = signal(PASSO);
  protected readonly busca = signal('');
  protected readonly subcategoria = signal('');
  protected readonly comPreco = signal('');
  protected readonly arma = signal('');
  protected readonly detalhe = signal<Item | null>(null);
  /** Formulário aberto; item null = cadastro novo. */
  protected readonly formulario = signal<{ item: Item | null } | null>(null);
  protected readonly sincronizando = signal(false);

  protected readonly situacoesPreco: Opcao<string>[] = [
    { valor: '', rotulo: 'Com e sem preço' },
    { valor: 'com', rotulo: 'Só com preço' },
    { valor: 'sem', rotulo: 'Só sem preço' },
  ];

  private readonly encontradas = computed(() =>
    montarEntradas(this.cadastro.itens() ?? [], this.cadastro.catalogo()?.armas ?? [], this.busca()),
  );
  protected readonly nosUpgrades = computed(() => this.aba() === 'upgrades');
  protected readonly atual = computed<Aba>(() => {
    const pedida = ABAS.find((a) => a.id === this.aba())?.id ?? 'armas';
    return abaComResultado(this.encontradas(), pedida);
  });
  protected readonly abas = computed(() => {
    const abas = ABAS.map((a) => ({ ...a, total: this.encontradas()[a.id].length as number | null }));
    return [...abas.slice(0, 2), { id: 'upgrades' as const, nome: 'Upgrades', total: null }, ...abas.slice(2)];
  });
  protected readonly subcategorias = computed<Opcao<string>[]>(() => {
    const nomes = new Map<string, number>();
    for (const e of this.encontradas()[this.atual()]) {
      const chave = this.atual() === 'attachments' ? (e.sugerido.slot ?? '') : (e.sugerido.subcategoria ?? '');
      if (chave) nomes.set(chave, (nomes.get(chave) ?? 0) + 1);
    }
    const todos = { armas: 'Todos os tipos', attachments: 'Todos os encaixes' }[this.atual() as string] ?? 'Todos os tipos';
    return [
      { valor: '', rotulo: todos },
      ...[...nomes]
        .map(([valor, n]) => ({ valor, rotulo: ROTULO_SLOT[valor] ?? valor, detalhe: String(n) }))
        .sort((a, b) => a.rotulo.localeCompare(b.rotulo)),
    ];
  });
  protected readonly armas = computed<Opcao<string>[]>(() => [
    { valor: '', rotulo: 'Servem em qualquer arma' },
    ...(this.cadastro.catalogo()?.armas ?? []).filter((a) => a.slots.length).map((a) => ({ valor: a.id, rotulo: `Servem em ${a.nome}`, detalhe: a.tipo })),
  ]);
  protected readonly armaEscolhida = computed(() =>
    this.atual() === 'attachments' ? this.cadastro.catalogo()?.armas.find((a) => a.id === this.arma()) : undefined,
  );
  protected readonly filtradas = computed(() => {
    const [aba, sub, preco, arma] = [this.atual(), this.subcategoria(), this.comPreco(), this.arma()];
    return this.encontradas()[aba].filter(
      (e) =>
        (!sub || (aba === 'attachments' ? e.sugerido.slot : e.sugerido.subcategoria) === sub) &&
        (!preco || e.itens.some((i) => (preco === 'com') === i.valorVenda > 0)) &&
        (aba !== 'attachments' || !arma || !!e.sugerido.armas?.includes(arma)),
    );
  });
  protected readonly visiveis = computed(() => this.filtradas().slice(0, this.limite()));
  protected readonly filtrando = computed(() => !!(this.subcategoria() || this.comPreco() || this.arma()));

  constructor() {
    this.cadastro.carregar();
  }

  protected trocarAba(aba: string) {
    this.limparFiltros();
    this.router.navigate([], { queryParams: { aba }, replaceUrl: true });
  }

  protected limparFiltros() {
    this.subcategoria.set('');
    this.comPreco.set('');
    this.arma.set('');
    this.limite.set(PASSO);
  }

  protected mostrarMais() {
    this.limite.update((n) => n + PASSO);
  }

  protected buscar(termo: string) {
    this.busca.set(termo);
    this.limparFiltros();
  }

  protected nomes(slots: string[]) {
    return slots.map((s) => ROTULO_SLOT[s].toLowerCase()).join(', ');
  }

  protected aoSalvar(item: Item) {
    this.cadastro.guardar(item);
    // Um item novo pode ter ido para outra aba.
    if (!this.formulario()?.item) this.trocarAba(abaDe(item));
  }

  protected async sincronizar() {
    this.sincronizando.set(true);
    const resposta = await this.avisos.tentar(this.api.sincronizar());
    if (resposta) {
      const { novos } = resposta.valor;
      await this.cadastro.carregar();
      this.avisos.mostrar(novos ? `Catálogo atualizado: ${novos} ${novos === 1 ? 'item novo' : 'itens novos'}.` : 'Catálogo atualizado. Nenhum item novo.');
    }
    this.sincronizando.set(false);
  }
}
