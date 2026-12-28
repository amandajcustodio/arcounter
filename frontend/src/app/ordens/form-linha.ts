import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { CampoValor } from '../comum/campo-valor';
import { Janela } from '../comum/janela';
import { Passos } from '../comum/passos';
import { ReaisPipe } from '../comum/reais';
import { Cadastro } from '../itens/cadastro';
import { ConfigArma, Configuracao } from '../itens/config-arma';
import { FotoItem } from '../itens/foto-item';
import { Catalogo, Item, LinhaOrdem, NovaLinha, rotuloVersao, pecasDaLinha } from '../modelos';

/** Janela para configurar um item antes de entrar na ordem, ou para editar um que já está nela. */
@Component({
  selector: 'app-form-linha',
  imports: [Janela, Passos, CampoValor, ConfigArma, FotoItem, ReaisPipe],
  template: `
    <app-janela [titulo]="item().nome" (fechou)="fechou.emit()">
      <form class="formulario" (submit)="$event.preventDefault(); enviar()">
        <div class="escolhido">
          <app-foto-item [foto]="item().foto" [nome]="item().nome" [enquadramento]="item().enquadramento" [raridade]="item().raridade" />
          <div>
            <p class="tipo">{{ item().categoria }}{{ item().subcategoria ? ' · ' + item().subcategoria : '' }}</p>
            @if (versoes().length > 1) {
              <p class="rotulo" id="rotulo-nivel">Nível</p>
              <div class="niveis" role="group" aria-labelledby="rotulo-nivel">
                @for (v of versoes(); track v.id) {
                  <button type="button" [attr.aria-pressed]="v.id === itemId()" (click)="trocarVersao(v)">{{ nivel(v, versoes()) }}</button>
                }
              </div>
            } @else if (item().descricao) {
              <p>{{ item().descricao }}</p>
            }
          </div>
        </div>

        @if (arma(); as a) {
          <app-config-arma [arma]="a" [nivel]="item().nivel" [itens]="itens()" [config]="config()" (mudou)="config.set($event)" />
        } @else if (item().categoria === 'Armas') {
          <p class="ajuda">Esta arma não está ligada ao catálogo de ARC Raiders, então não há attachments nem upgrades para escolher.</p>
        }

        <div class="dupla">
          <div>
            <label for="linha-quantidade">Quantidade</label>
            <app-passos idCampo="linha-quantidade" [min]="minimo()" [valor]="quantidade()" (mudou)="quantidade.set($event)" />
          </div>
          <div>
            <label for="linha-valor">{{ arma() ? 'Preço da arma, sem extras' : 'Preço por unidade' }}</label>
            <app-campo-valor idCampo="linha-valor" vazio="Definir preço" [(valor)]="valorBase" />
          </div>
        </div>
        @if (podeGuardarPreco()) {
          <label class="marcar">
            <input type="checkbox" [checked]="guardarPreco()" (change)="escolhaGuardar.set($any($event.target).checked)" />
            Usar este preço também nas próximas ordens
          </label>
        }
        <div>
          <label for="linha-observacao">Observação (opcional)</label>
          <input id="linha-observacao" maxlength="500" autocomplete="off" [value]="observacao()" (input)="observacao.set($any($event.target).value)" />
        </div>
        <ng-content />

        <div class="rodape-janela">
          <p>
            <strong class="total">{{ total() | reais }}</strong>
            @if (quantidade() > 1 || extras()) { <span class="apagado">{{ unitario() | reais }} por unidade</span> }
          </p>
          <button type="submit" class="botao primario" [disabled]="ocupado() || salvando()">{{ inicial() ? 'Salvar alterações' : 'Adicionar à ordem' }}</button>
        </div>
      </form>
    </app-janela>
  `,
})
export class FormLinha implements OnInit {
  private readonly cadastro = inject(Cadastro);
  readonly itens = input.required<Item[]>();
  readonly catalogo = input.required<Catalogo>();
  /** Item que começa escolhido e, em uma arma, os níveis que dá para trocar. */
  readonly itemInicial = input.required<Item>();
  readonly versoes = input<Item[]>([]);
  /** Linha em edição. Os valores já gravados nela são mantidos. */
  readonly inicial = input<(NovaLinha & { valorBase: number; gravada?: LinhaOrdem }) | null>(null);
  readonly ocupado = input(false);
  readonly enviou = output<NovaLinha>();
  readonly fechou = output<void>();

  protected readonly nivel = rotuloVersao;
  protected readonly itemId = signal(0);
  protected readonly quantidade = signal(1);
  protected readonly valorBase = signal<number | null>(0);
  protected readonly observacao = signal('');
  protected readonly config = signal<Configuracao>({ attachments: [], upgrades: [] });
  protected readonly salvando = signal(false);
  protected readonly escolhaGuardar = signal<boolean | null>(null);

  protected readonly item = computed(() => this.itens().find((i) => i.id === this.itemId()) ?? this.itemInicial());
  protected readonly arma = computed(() => this.catalogo().armas.find((a) => a.id === this.item().arma));
  protected readonly minimo = computed(() => {
    const gravada = this.inicial()?.gravada;
    return Math.max(1, gravada?.entregue ?? 0, (gravada?.contas ?? []).reduce((soma, c) => soma + c.quantidade, 0), ...(gravada ? pecasDaLinha(gravada).map((p) => p.feitos) : []));
  });
  protected readonly podeGuardarPreco = computed(
    () => !this.inicial()?.gravada && !!this.valorBase() && this.valorBase() !== this.item().valorVenda,
  );
  /** Um item sem preço no catálogo já vem marcado; mudar um preço que existe precisa ser escolhido. */
  protected readonly guardarPreco = computed(() => this.escolhaGuardar() ?? !this.item().valorVenda);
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
  protected readonly total = computed(() => this.unitario() * this.quantidade());

  ngOnInit() {
    const linha = this.inicial();
    const item = this.itemInicial();
    this.itemId.set(item.id);
    this.valorBase.set(linha?.valorBase ?? item.valorVenda);
    this.quantidade.set(linha?.quantidade ?? 1);
    this.observacao.set(linha?.observacao ?? '');
    const { attachments, upgrades } = linha ?? item;
    this.config.set({ attachments, upgrades });
  }

  protected trocarVersao(item: Item) {
    this.itemId.set(item.id);
    this.valorBase.set(item.valorVenda);
    // Os níveis de uma arma têm os mesmos encaixes, então os attachments escolhidos continuam valendo.
    this.config.update((c) => ({ attachments: c.attachments, upgrades: item.upgrades }));
  }

  protected async enviar() {
    const valorBase = this.valorBase();
    if (valorBase === null || this.salvando()) return;
    const item = this.item();
    if (this.podeGuardarPreco() && this.guardarPreco()) {
      this.salvando.set(true);
      const ok = await this.cadastro.definirPreco(item, valorBase);
      this.salvando.set(false);
      if (!ok) return;
    }
    const linha: NovaLinha = { itemId: item.id, quantidade: this.quantidade(), observacao: this.observacao().trim(), ...this.config() };
    // Sem alteração à mão, o servidor busca o preço do catálogo na hora de gravar.
    if (valorBase !== (this.inicial()?.gravada ? this.inicial()!.valorBase : this.item().valorVenda)) linha.valorBase = valorBase;
    this.enviou.emit(linha);
  }
}
