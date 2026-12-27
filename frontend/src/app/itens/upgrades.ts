import { Component, computed, inject, input } from '@angular/core';
import { Avisos } from '../avisos';
import { CampoValor } from '../comum/campo-valor';
import { Arma, Upgrade, normalizar } from '../modelos';
import { Cadastro } from './cadastro';
import { FotoItem } from './foto-item';

/** Preço dos upgrades de cada arma Amplificada, todos à vista. */
@Component({
  selector: 'app-upgrades',
  imports: [CampoValor, FotoItem],
  template: `
    <p class="ajuda">Só armas Amplificadas têm upgrades. O preço de cada um é somado ao da arma quando você o escolhe em uma ordem.</p>
    <div class="armas-upgrades">
      @for (a of armas(); track a.arma.id) {
        <section class="cartao">
          <header>
            <app-foto-item [foto]="a.foto" [nome]="a.arma.nome" />
            <div><p class="tipo">{{ a.arma.tipo }}</p><h2>{{ a.arma.nome }}</h2></div>
          </header>
          <ul>
            @for (u of a.arma.upgrades; track u.id) {
              <li>
                <div>
                  <strong>{{ u.nome }}</strong>
                  <p>{{ u.descricao }}</p>
                  <p class="tipo">Gasta {{ materiais(u) }}@if (u.pesquisa) { · Pesquisa: {{ u.pesquisa }} }</p>
                </div>
                <app-campo-valor vazio="Definir preço" [rotulo]="'Preço de ' + u.nome + ' em ' + a.arma.nome" [valor]="u.valor"
                  (confirmou)="salvar(a.arma, u, $event)" (keydown.enter)="$any($event.target).blur()" />
              </li>
            }
          </ul>
        </section>
      } @empty {
        <p class="vazio">Nenhum upgrade com esse nome.</p>
      }
    </div>
  `,
})
export class Upgrades {
  private readonly avisos = inject(Avisos);
  private readonly cadastro = inject(Cadastro);
  readonly busca = input('');

  protected readonly armas = computed(() => {
    const palavras = normalizar(this.busca().trim()).split(/\s+/);
    const doJogo = (this.cadastro.itens() ?? []).filter((i) => i.arma && i.jogoId);
    const ocultas = new Set(doJogo.map((i) => i.arma));
    for (const i of doJogo) if (!i.oculto) ocultas.delete(i.arma);
    return (this.cadastro.catalogo()?.armas ?? [])
      .filter((a) => {
        const alvo = normalizar(`${a.nome} ${a.tipo} ${a.upgrades.map((u) => `${u.nome} ${u.nomeEn}`).join(' ')}`);
        return a.upgrades.length && !ocultas.has(a.id) && palavras.every((p) => alvo.includes(p));
      })
      .map((arma) => ({ arma, foto: this.cadastro.itens()?.find((i) => i.arma === arma.id && i.jogoId)?.foto ?? null }));
  });

  protected materiais(u: Upgrade) {
    return u.materiais.map((m) => `${m.quantidade}x ${m.nome}`).join(', ');
  }

  protected async salvar(arma: Arma, upgrade: Upgrade, valor: number) {
    if (valor === upgrade.valor) return;
    if (await this.cadastro.definirPrecoUpgrade(arma.id, upgrade.id, valor)) this.avisos.mostrar(`Preço de ${upgrade.nome} salvo.`);
  }
}
