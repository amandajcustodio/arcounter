import { DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Janela } from '../comum/janela';
import { ReaisPipe } from '../comum/reais';
import { Catalogo, Item, Parte, ROTULO_RARIDADE, ROTULO_SLOT, rotuloNivel } from '../modelos';
import { CompradoresItem } from './compradores';
import { FotoItem } from './foto-item';
import { Partes } from './partes';

@Component({
  selector: 'app-detalhe-item',
  imports: [Janela, FotoItem, CompradoresItem, Partes, ReaisPipe, DecimalPipe],
  template: `
    <app-janela [titulo]="item().nome" (fechou)="fechou.emit()">
      <div class="ficha">
        <app-foto-item [foto]="item().foto" [nome]="item().nome" [enquadramento]="item().enquadramento" [raridade]="item().raridade" />
        <dl>
          <div><dt>Preço</dt><dd>{{ item().valorVenda ? (item().valorVenda | reais) : 'Sem preço' }}</dd></div>
          <div><dt>Categoria</dt><dd>{{ item().categoria }}{{ item().subcategoria ? ' · ' + item().subcategoria : '' }}</dd></div>
          @if (item().nivel; as n) { <div><dt>Nível</dt><dd>{{ arma()?.nivelUnico && n < 5 ? 'Nível único' : nivel(n) }}</dd></div> }
          @if (item().raridade) { <div><dt>Raridade no jogo</dt><dd>{{ raridades[item().raridade!] || item().raridade }}</dd></div> }
          @if (item().valorJogo; as v) { <div><dt>Preço no jogo</dt><dd>{{ v | number }} moedas</dd></div> }
          @if (item().nomeEn && item().nomeEn !== item().nome) { <div><dt>Nome em inglês</dt><dd>{{ item().nomeEn }}</dd></div> }
          @if (item().slot; as s) { <div><dt>Encaixe</dt><dd>{{ slots[s] }}</dd></div> }
        </dl>
      </div>
      @if (item().descricao) { <p>{{ item().descricao }}</p> }

      @if (arma(); as a) {
        <h3>Configuração</h3>
        <p>{{ a.slots.length ? 'Encaixes para attachments: ' + nomesSlots(a.slots) : 'Não aceita attachments' }}.</p>
        @if (configuracao().length) { <p>Padrão deste cadastro: {{ configuracao().join(', ') }}.</p> }
      }
      @if (item().slot) {
        <h3>Armas compatíveis</h3>
        <p>{{ compativeis() || 'Nenhuma' }}</p>
      }

      <h3>Quem já comprou</h3>
      <app-compradores [item]="item()" />

      <h3>Materiais para fabricar</h3>
      @if (item().nivel! > 1 && item().composicao.length) {
        <p class="apagado">Já inclui a fabricação dos níveis anteriores da arma.</p>
      }
      @if (partes(); as p) { <app-partes [partes]="p" /> }
      <div class="rodape-janela"><button type="button" class="botao primario" (click)="editar.emit()">Editar cadastro</button></div>
    </app-janela>
  `,
})
export class DetalheItem implements OnInit {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);
  readonly item = input.required<Item>();
  readonly itens = input.required<Item[]>();
  readonly catalogo = input.required<Catalogo>();
  readonly fechou = output<void>();
  readonly editar = output<void>();

  protected readonly slots = ROTULO_SLOT;
  protected readonly raridades = ROTULO_RARIDADE;
  protected readonly nivel = rotuloNivel;
  protected readonly partes = signal<Parte[] | null>(null);
  protected readonly arma = computed(() => this.catalogo().armas.find((a) => a.id === this.item().arma));
  protected readonly configuracao = computed(() => [
    ...this.item().attachments.map((id) => this.itens().find((i) => i.id === id)?.nome ?? 'Attachment excluído'),
    ...this.item().upgrades.map((id) => this.arma()?.upgrades.find((u) => u.id === id)?.nome ?? id),
  ]);
  protected readonly compativeis = computed(() =>
    this.catalogo().armas.filter((a) => this.item().armas?.includes(a.id)).map((a) => a.nome).join(', '),
  );

  protected nomesSlots(slots: string[]) {
    return slots.map((s) => ROTULO_SLOT[s].toLowerCase()).join(', ');
  }

  async ngOnInit() {
    const resposta = await this.avisos.tentar(this.api.materiaisDoItem(this.item().id));
    if (resposta) this.partes.set(resposta.valor);
  }
}
