import { Component, OnInit, computed, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CampoValor } from '../comum/campo-valor';
import { ReaisPipe, reais } from '../comum/reais';
import { Opcao, Seletor } from '../comum/seletor';
import { ConfigArma, Configuracao } from '../itens/config-arma';
import { CATEGORIAS, Catalogo, Item, LinhaOrdem, NovaLinha } from '../modelos';

/** Escolhe (ou edita) um item da ordem: quantidade, configuração, valor e observação. */
@Component({
  selector: 'app-form-linha',
  imports: [RouterLink, Seletor, CampoValor, ConfigArma, ReaisPipe],
  template: `
    @if (itens().length) {
      <form class="formulario" (submit)="$event.preventDefault(); enviar()">
        <div class="seletor">
          @if (!inicial()) {
            <div>
              <label [attr.for]="prefixo() + 'item'">Item</label>
              <app-seletor [idCampo]="prefixo() + 'item'" vazio="Busque um item pelo nome" [opcoes]="opcoes()" [valor]="itemId()" (mudou)="trocarItem($event)" />
            </div>
          }
          <div>
            <label [attr.for]="prefixo() + 'quantidade'">Quantidade</label>
            <input [id]="prefixo() + 'quantidade'" type="number" required [min]="minimo()" step="1" [value]="quantidade()"
              (input)="quantidade.set($any($event.target).valueAsNumber)" />
          </div>
          <div>
            <label [attr.for]="prefixo() + 'valor'">{{ arma() ? 'Valor da arma' : 'Valor por unidade' }}</label>
            <app-campo-valor [idCampo]="prefixo() + 'valor'" [(valor)]="valorBase" />
          </div>
        </div>

        @if (item(); as i) {
          @if (arma(); as a) {
            <app-config-arma [arma]="a" [nivel]="i.nivel" [itens]="itens()" [config]="config()" (mudou)="config.set($event)" />
          } @else if (i.categoria === 'Armas') {
            <p class="dica">Esta arma não está ligada ao catálogo de ARC Raiders, então não há attachments nem upgrades para escolher.</p>
          }
          <div>
            <label [attr.for]="prefixo() + 'observacao'">Observação (opcional)</label>
            <input [id]="prefixo() + 'observacao'" maxlength="500" autocomplete="off" [value]="observacao()"
              (input)="observacao.set($any($event.target).value)" />
          </div>
          @if (!inicial() && !i.valorVenda) {
            <p class="dica">Este item está sem valor no cadastro. Digite o valor acima para usar só nesta ordem.</p>
          }
          <div class="fecho">
            <p>
              <strong class="dinheiro">{{ total() | reais }}</strong>
              @if (quantidade() > 1 || extras()) { <span class="apagado">{{ unitario() | reais }} por unidade</span> }
            </p>
            <button type="submit" class="botao" [class.primario]="!!inicial()">{{ inicial() ? 'Salvar alterações' : 'Adicionar item' }}</button>
          </div>
        }
      </form>
    } @else {
      <p class="apagado">Não há itens no cadastro. <a routerLink="/itens">Cadastrar itens</a></p>
    }
  `,
})
export class FormLinha implements OnInit {
  readonly itens = input.required<Item[]>();
  readonly catalogo = input.required<Catalogo>();
  /** Linha em edição. Os valores já gravados nela são mantidos. */
  readonly inicial = input<(NovaLinha & { valorBase: number; gravada?: LinhaOrdem }) | null>(null);
  readonly prefixo = input('linha-');
  readonly enviou = output<NovaLinha>();

  protected readonly itemId = signal<number | null>(null);
  protected readonly quantidade = signal(1);
  protected readonly valorBase = signal<number | null>(null);
  protected readonly observacao = signal('');
  protected readonly config = signal<Configuracao>({ attachments: [], upgrades: [] });

  protected readonly item = computed(() => this.itens().find((i) => i.id === this.itemId()));
  protected readonly arma = computed(() => this.catalogo().armas.find((a) => a.id === this.item()?.arma));
  protected readonly minimo = computed(() => {
    const gravada = this.inicial()?.gravada;
    return Math.max(1, gravada?.entregue ?? 0, gravada?.concluidos ?? 0);
  });
  protected readonly opcoes = computed<Opcao<number>[]>(() =>
    CATEGORIAS.toReversed().flatMap((c) =>
      this.itens()
        .filter((i) => i.categoria === c)
        .map((i) => ({
          valor: i.id,
          rotulo: i.nome,
          detalhe: [i.subcategoria, i.valorVenda ? reais(i.valorVenda) : 'sem valor definido'].filter(Boolean).join(' · '),
          grupo: c,
          busca: i.nomePt ?? '',
          foto: i.foto,
          enquadramento: i.enquadramento,
        })),
    ),
  );
  protected readonly extras = computed(() => {
    const gravada = this.inicial()?.gravada;
    const { attachments, upgrades } = this.config();
    const valores = [
      ...attachments.map(
        (id) =>
          gravada?.attachments.find((a) => a.itemId === id)?.valor ?? this.itens().find((i) => i.id === id)?.valorVenda ?? 0,
      ),
      ...upgrades.map(
        (id) => gravada?.upgrades.find((u) => u.id === id)?.valor ?? this.arma()?.upgrades.find((u) => u.id === id)?.valor ?? 0,
      ),
    ];
    return valores.reduce((s, v) => s + v, 0);
  });
  protected readonly unitario = computed(() => (this.valorBase() ?? 0) + this.extras());
  protected readonly total = computed(() => this.unitario() * (this.quantidade() || 0));

  ngOnInit() {
    const linha = this.inicial();
    if (!linha) return;
    this.itemId.set(linha.itemId);
    this.quantidade.set(linha.quantidade);
    this.valorBase.set(linha.valorBase);
    this.observacao.set(linha.observacao);
    this.config.set({ attachments: linha.attachments, upgrades: linha.upgrades });
  }

  protected trocarItem(id: number) {
    this.itemId.set(id);
    const item = this.item()!;
    this.valorBase.set(item.valorVenda);
    this.config.set({ attachments: item.attachments, upgrades: item.upgrades });
  }

  /** Envia a escolha atual, se houver uma válida. Também é chamado pela tela de nova ordem ao salvar. */
  enviar() {
    const itemId = this.itemId();
    const quantidade = this.quantidade();
    const valorBase = this.valorBase();
    if (!itemId || !Number.isInteger(quantidade) || quantidade < 1 || valorBase === null) return;
    const linha: NovaLinha = { itemId, quantidade, observacao: this.observacao(), ...this.config() };
    const referencia = this.inicial()?.valorBase ?? this.item()?.valorVenda;
    // Sem alteração à mão, o servidor busca o valor do cadastro na hora de gravar.
    if (valorBase !== referencia) linha.valorBase = valorBase;
    this.enviou.emit(linha);
    if (this.inicial()) return;
    this.itemId.set(null);
    this.quantidade.set(1);
    this.valorBase.set(null);
    this.observacao.set('');
    this.config.set({ attachments: [], upgrades: [] });
  }
}
