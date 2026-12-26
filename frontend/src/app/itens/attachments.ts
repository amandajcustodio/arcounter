import { Component, computed, inject, signal } from '@angular/core';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { CampoValor } from '../comum/campo-valor';
import { Opcao, Seletor } from '../comum/seletor';
import { Item, ROTULO_SLOT, Upgrade, normalizar } from '../modelos';
import { Cadastro } from './cadastro';
import { CartaoItem } from './cartao-item';
import { DetalheItem } from './detalhe-item';
import { FormItem } from './form-item';

/** Attachments de armas e, na mesma tela, o valor dos upgrades das armas Amplificadas. */
@Component({
  selector: 'app-attachments',
  imports: [Seletor, CampoValor, CartaoItem, DetalheItem, FormItem],
  template: `
    <div class="cabecalho">
      <h1>Attachments</h1>
      <button type="button" class="botao primario" [disabled]="!cadastro.catalogo()" (click)="formulario.set({ item: null })">Cadastrar attachment</button>
    </div>

    @if (cadastro.itens(); as itens) {
      @if (cadastro.catalogo(); as catalogo) {
        <div class="filtros">
          <input type="search" placeholder="Buscar pelo nome" aria-label="Buscar pelo nome" (input)="busca.set($any($event.target).value)" />
          <app-seletor rotulo="Encaixe" [opcoes]="slots" [valor]="slot()" (mudou)="slot.set($event)" />
          <app-seletor rotulo="Arma compatível" [opcoes]="armas()" [valor]="arma()" (mudou)="arma.set($event)" />
        </div>
        @if (armaEscolhida(); as a) {
          <p class="contagem">{{ a.nome }} aceita {{ a.slots.length }} attachment(s), um por encaixe{{ a.slots.length ? ': ' + nomes(a.slots) : '' }}.</p>
        }

        @for (g of grupos(); track g.slot) {
          <section class="grupo-slot">
            <h2>{{ g.nome }}</h2>
            <ul class="grade-itens">
              @for (item of g.itens; track item.id) {
                <li><app-cartao-item [item]="item" (ver)="detalhe.set(item)" (editar)="formulario.set({ item })" (excluir)="cadastro.excluir(item)" /></li>
              }
            </ul>
          </section>
        } @empty {
          <p class="vazio">Nenhum attachment com esse filtro.</p>
        }

        <section class="cartao">
          <h2>Upgrades das armas Amplificadas</h2>
          <p class="apagado">Defina o valor de cada upgrade. Ele é somado ao valor da arma quando o upgrade é escolhido em uma ordem.</p>
          <div class="escolha-arma">
            <app-seletor rotulo="Arma Amplificada" vazio="Escolha uma arma Amplificada" [opcoes]="amplificadas()" [valor]="armaUpgrades()" (mudou)="armaUpgrades.set($event)" />
          </div>
          @for (u of upgrades(); track armaUpgrades() + u.id) {
            <form class="valor-upgrade" (submit)="$event.preventDefault(); salvarUpgrade(u, campo.valor())">
              <div>
                <strong>{{ u.nome }}</strong>
                <p class="apagado">{{ u.descricao }}</p>
                <p>{{ materiais(u) }}@if (u.pesquisa) { · Pesquisa: {{ u.pesquisa }} }</p>
              </div>
              <app-campo-valor #campo [rotulo]="'Valor de ' + u.nome" [valor]="u.valor" />
              <button type="submit" class="botao" [attr.aria-label]="'Salvar valor de ' + u.nome">Salvar</button>
            </form>
          }
        </section>

        @if (detalhe(); as item) {
          <app-detalhe-item [item]="item" [itens]="itens" [catalogo]="catalogo" (fechou)="detalhe.set(null)" (editar)="detalhe.set(null); formulario.set({ item })" />
        }
        @if (formulario(); as f) {
          <app-form-item [item]="f.item" [novoAttachment]="true" [itens]="itens" [catalogo]="catalogo" (salvo)="cadastro.guardar($event)" (fechou)="formulario.set(null)" />
        }
      }
    }
  `,
})
export class AttachmentsPagina {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);
  protected readonly cadastro = inject(Cadastro);

  protected readonly busca = signal('');
  protected readonly slot = signal('');
  protected readonly arma = signal('');
  protected readonly armaUpgrades = signal<string | null>(null);
  protected readonly detalhe = signal<Item | null>(null);
  protected readonly formulario = signal<{ item: Item | null } | null>(null);

  protected readonly slots: Opcao<string>[] = [
    { valor: '', rotulo: 'Todos os encaixes' },
    ...Object.entries(ROTULO_SLOT).map(([valor, rotulo]) => ({ valor, rotulo })),
  ];
  protected readonly armas = computed<Opcao<string>[]>(() => [
    { valor: '', rotulo: 'Todas as armas' },
    ...(this.cadastro.catalogo()?.armas ?? []).map((a) => ({ valor: a.id, rotulo: a.nome, detalhe: a.tipo })),
  ]);
  protected readonly amplificadas = computed<Opcao<string>[]>(() =>
    (this.cadastro.catalogo()?.armas ?? []).filter((a) => a.upgrades.length).map((a) => ({ valor: a.id, rotulo: `${a.nome} Amplificada`, detalhe: a.tipo })),
  );
  protected readonly armaEscolhida = computed(() => this.cadastro.catalogo()?.armas.find((a) => a.id === this.arma()));
  protected readonly upgrades = computed(
    () => this.cadastro.catalogo()?.armas.find((a) => a.id === this.armaUpgrades())?.upgrades ?? [],
  );
  protected readonly grupos = computed(() => {
    const termo = normalizar(this.busca().trim());
    const itens = (this.cadastro.itens() ?? []).filter(
      (i) =>
        i.slot &&
        (!this.slot() || i.slot === this.slot()) &&
        (!this.arma() || i.armas?.includes(this.arma())) &&
        normalizar(`${i.nome} ${i.nomePt ?? ''}`).includes(termo),
    );
    return Object.entries(ROTULO_SLOT)
      .map(([slot, nome]) => ({ slot, nome, itens: itens.filter((i) => i.slot === slot) }))
      .filter((g) => g.itens.length);
  });

  constructor() {
    this.cadastro.carregar();
  }

  protected nomes(slots: string[]) {
    return slots.map((s) => ROTULO_SLOT[s].toLowerCase()).join(', ');
  }

  protected materiais(u: Upgrade) {
    return u.materiais.map((m) => `${m.quantidade}x ${m.nome}`).join(', ');
  }

  protected async salvarUpgrade(upgrade: Upgrade, valor: number | null) {
    const arma = this.armaUpgrades();
    if (!arma || valor === null) return;
    const resposta = await this.avisos.tentar(this.api.editarUpgrade(arma, upgrade.id, valor));
    if (!resposta) return;
    this.cadastro.catalogo.set(resposta.valor);
    this.avisos.mostrar(`Valor de ${upgrade.nome} salvo.`);
  }
}
