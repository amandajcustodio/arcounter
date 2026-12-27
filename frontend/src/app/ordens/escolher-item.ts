import { DecimalPipe } from '@angular/common';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { reais } from '../comum/reais';
import { Cadastro } from '../itens/cadastro';
import { FotoItem } from '../itens/foto-item';
import { ABAS, Aba, Entrada, abaComResultado, montarEntradas } from '../itens/vitrine';

const PASSO = 40;

/** Vitrine para escolher o que entra na ordem, clicando na imagem. */
@Component({
  selector: 'app-escolher-item',
  imports: [FotoItem, DecimalPipe],
  template: `
    <input type="search" class="busca" placeholder="Buscar arma ou item, em inglês ou português" aria-label="Buscar item para a ordem"
      [value]="busca()" (input)="busca.set($any($event.target).value); limite.set(passo)" />
    <div class="abas" role="group" aria-label="Tipo de item">
      @for (a of abas(); track a.id) {
        <button type="button" [attr.aria-pressed]="a.id === atual()" (click)="aba.set(a.id); limite.set(passo)">
          {{ a.nome }} <span>{{ a.total | number }}</span>
        </button>
      }
    </div>
    <ul class="vitrine">
      @for (e of visiveis(); track e.chave) {
        <li>
          <button type="button" (click)="escolheu.emit(e)">
            <app-foto-item [foto]="e.sugerido.foto" [nome]="e.nome" [enquadramento]="e.sugerido.enquadramento" [raridade]="e.itens.length > 1 ? null : e.sugerido.raridade" />
            <strong>{{ e.nome }}</strong>
            <small>{{ preco(e) }}</small>
            @if (quantos(e); as n) { <span class="selo" [attr.aria-label]="n + ' na ordem'">{{ n | number }}</span> }
          </button>
        </li>
      } @empty {
        <li class="vazio">{{ busca() ? 'Nada encontrado para "' + busca() + '".' : 'Nenhum item aqui.' }}</li>
      }
    </ul>
    @if (entradas().length > visiveis().length) {
      <button type="button" class="botao mais-itens" (click)="limite.set(limite() + passo)">Mostrar mais</button>
    }
  `,
})
export class EscolherItem {
  private readonly cadastro = inject(Cadastro);
  /** Unidades de cada item que já estão na ordem. */
  readonly naOrdem = input<Map<number, number>>(new Map());
  readonly escolheu = output<Entrada>();

  protected readonly passo = PASSO;
  protected readonly limite = signal(PASSO);
  protected readonly busca = signal('');
  protected readonly aba = signal<Aba>('armas');
  private readonly encontradas = computed(() =>
    montarEntradas((this.cadastro.itens() ?? []).filter((i) => !i.oculto), this.cadastro.catalogo()?.armas ?? [], this.busca()),
  );
  protected readonly abas = computed(() => ABAS.map((a) => ({ ...a, total: this.encontradas()[a.id].length })));
  protected readonly atual = computed(() => abaComResultado(this.encontradas(), this.aba()));
  /** O que já tem preço vem primeiro; os esquemas vão para o fim, para não serem confundidos com o próprio item. */
  protected readonly entradas = computed(() => {
    const semPreco = (e: Entrada) => Number(!e.itens.some((i) => i.valorVenda));
    const esquema = (e: Entrada) => Number(e.tipo.startsWith('Projeto'));
    return this.encontradas()[this.atual()].toSorted((a, b) => semPreco(a) - semPreco(b) || esquema(a) - esquema(b));
  });
  protected readonly visiveis = computed(() => this.entradas().slice(0, this.limite()));

  protected preco(e: Entrada) {
    const precos = e.itens.map((i) => i.valorVenda).filter(Boolean);
    if (!precos.length) return 'Sem preço';
    const menor = Math.min(...precos);
    return menor === Math.max(...precos) ? reais(menor) : `a partir de ${reais(menor)}`;
  }

  protected quantos(e: Entrada) {
    return e.itens.reduce((s, i) => s + (this.naOrdem().get(i.id) ?? 0), 0);
  }
}
