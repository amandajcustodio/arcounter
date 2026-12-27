import { Component, computed, inject, input, linkedSignal, output } from '@angular/core';
import { Avisos } from '../avisos';
import { CampoValor } from '../comum/campo-valor';
import { Icone } from '../comum/icone';
import { AMPLIFICADA, Item, rotuloVersao } from '../modelos';
import { Cadastro } from './cadastro';
import { FotoItem } from './foto-item';
import { Entrada } from './vitrine';

/** Ficha do catálogo. Uma arma mostra todos os níveis em uma ficha só; o preço é editado aqui mesmo. */
@Component({
  selector: 'app-cartao-item',
  imports: [FotoItem, CampoValor, Icone],
  template: `
    <button type="button" class="abrir" tabindex="-1" aria-hidden="true" (click)="ver.emit(item())">
      <app-foto-item [foto]="item().foto" [nome]="item().nome" [enquadramento]="item().enquadramento" [raridade]="item().raridade" />
    </button>
    <div class="info">
      <p class="tipo">{{ entrada().tipo }}</p>
      <h3><button type="button" class="nome" [attr.aria-label]="'Ver detalhes de ' + item().nome" (click)="ver.emit(item())">{{ item().nome }}</button></h3>
      @if (item().nivel === amplificada) {
        <p class="tipo">{{ item().upgrades.length }} {{ item().upgrades.length === 1 ? 'upgrade' : 'upgrades' }}</p>
      }
    </div>
    <div class="icones">
      <button type="button" class="botao so-icone" title="Editar" [attr.aria-label]="'Editar ' + item().nome" (click)="editar.emit(item())"><app-icone nome="editar" /></button>
      <button type="button" class="botao so-icone" [title]="item().oculto ? 'Mostrar no catálogo' : 'Ocultar'" [attr.aria-label]="(item().oculto ? 'Mostrar ' : 'Ocultar ') + entrada().nome"
        (click)="cadastro.ocultar(entrada().itens, entrada().nome, !item().oculto)"><app-icone [nome]="item().oculto ? 'mostrar' : 'ocultar'" /></button>
      <button type="button" class="botao so-icone apagar" title="Excluir" [attr.aria-label]="'Excluir ' + item().nome" (click)="cadastro.excluir(item())"><app-icone nome="excluir" /></button>
    </div>
    <div class="base">
      @if (entrada().itens.length > 1) {
        <div class="niveis" role="group" [attr.aria-label]="'Nível de ' + entrada().nome">
          @for (i of entrada().itens; track i.id) {
            <button type="button" [attr.aria-pressed]="i.id === item().id" [class.com-preco]="i.valorVenda"
              [title]="rotulo(i, entrada().itens) + (i.valorVenda ? ' (com preço)' : ' (sem preço)')" [attr.aria-label]="rotulo(i, entrada().itens)" (click)="escolhido.set(i.id)">
              {{ i.nivel === amplificada ? 'Amp.' : rotulo(i, entrada().itens) === 'Nível único' ? 'Único' : i.nivel }}
            </button>
          }
        </div>
      }
      @for (i of [item()]; track i.id) {
        <app-campo-valor vazio="Definir preço" [rotulo]="'Preço de ' + i.nome" [valor]="i.valorVenda"
          (confirmou)="salvarPreco(i, $event)" (keydown.enter)="$any($event.target).blur()" />
      }
    </div>
  `,
  host: { class: 'cartao ficha-item' },
})
export class CartaoItem {
  private readonly avisos = inject(Avisos);
  protected readonly cadastro = inject(Cadastro);
  readonly entrada = input.required<Entrada>();
  readonly ver = output<Item>();
  readonly editar = output<Item>();
  protected readonly amplificada = AMPLIFICADA;
  protected readonly rotulo = rotuloVersao;

  /** Nível à mostra. Continua o mesmo quando um preço é salvo; muda só se a busca apontar outro. */
  protected readonly escolhido = linkedSignal<Entrada, number>({
    source: this.entrada,
    computation: (e, antes) =>
      antes && antes.source.sugerido.id === e.sugerido.id && e.itens.some((i) => i.id === antes.value) ? antes.value : e.sugerido.id,
  });
  protected readonly item = computed(() => this.entrada().itens.find((i) => i.id === this.escolhido()) ?? this.entrada().sugerido);

  protected async salvarPreco(item: Item, valor: number) {
    if (valor === item.valorVenda) return;
    if (await this.cadastro.definirPreco(item, valor)) {
      this.avisos.mostrar(valor ? `Preço de ${item.nome} salvo.` : `${item.nome} ficou sem preço.`);
    }
  }
}
