import { Component, computed, input, linkedSignal, output } from '@angular/core';
import { Janela } from '../comum/janela';
import { Seletor } from '../comum/seletor';
import { Bloco, Painel } from '../modelos';
import { OPCOES_DADO, ajustar, divisoesDe, ordensDe, tiposDe, tituloDe } from './arranjo';
import { BlocoPainel } from './bloco';
import { Agrupamento } from './periodos';

/** Escolhe o dado de um bloco do dashboard e como ele aparece, com uma prévia. */
@Component({
  selector: 'app-form-bloco',
  imports: [Janela, Seletor, BlocoPainel],
  template: `
    <app-janela [titulo]="inicial() ? 'Editar bloco' : 'Novo bloco'" (fechou)="fechou.emit()">
      <form class="formulario" (submit)="$event.preventDefault(); salvou.emit(bloco())">
        <div class="dupla">
          <div>
            <p class="rotulo">Dado</p>
            <app-seletor rotulo="Dado" [opcoes]="dadosPossiveis" [valor]="bloco().dado" (mudou)="mudar({ dado: $event })" />
          </div>
          <div>
            <p class="rotulo">Mostrar como</p>
            <app-seletor rotulo="Mostrar como" [opcoes]="tipos()" [valor]="bloco().tipo" (mudou)="mudar({ tipo: $event })" />
          </div>
          @if (divisoes().length) {
            <div>
              <p class="rotulo">Separar por</p>
              <app-seletor rotulo="Separar por" [opcoes]="divisoes()" [valor]="bloco().por" (mudou)="mudar({ por: $event })" />
            </div>
            <div>
              <p class="rotulo">Ordem dos dados</p>
              <app-seletor rotulo="Ordem dos dados" [opcoes]="ordens()" [valor]="bloco().ordem" (mudou)="mudar({ ordem: $event })" />
            </div>
          }
        </div>
        <section aria-label="Prévia">
          <h3>{{ titulo() }}</h3>
          <app-bloco [bloco]="bloco()" [dados]="dados()" [agrupamento]="agrupamento()" />
        </section>
        <div class="rodape-janela"><button type="submit" class="botao primario">{{ inicial() ? 'Salvar bloco' : 'Adicionar bloco' }}</button></div>
      </form>
    </app-janela>
  `,
  styles: `
    .rotulo { margin-bottom: 0.35rem; color: var(--apagado); }
    section { padding: 1rem; background: var(--campo); border-radius: var(--raio); }
    h3 { margin: 0 0 0.5rem; }
  `,
})
export class FormBloco {
  /** null para criar um. */
  readonly inicial = input.required<Bloco | null>();
  readonly dados = input.required<Painel>();
  readonly agrupamento = input.required<Agrupamento>();
  readonly salvou = output<Bloco>();
  readonly fechou = output<void>();

  protected readonly dadosPossiveis = OPCOES_DADO;
  protected readonly bloco = linkedSignal<Bloco>(() => this.inicial() ?? ajustar({ dado: OPCOES_DADO[0].valor, tipo: 'numero', por: '', ordem: '' }));
  protected readonly tipos = computed(() => tiposDe(this.bloco().dado));
  protected readonly divisoes = computed(() => divisoesDe(this.bloco()));
  protected readonly ordens = computed(() => ordensDe(this.bloco()));
  protected readonly titulo = computed(() => tituloDe(this.bloco()));

  protected mudar(escolha: Partial<Bloco>) {
    this.bloco.update((b) => ajustar({ ...b, ...escolha }));
  }
}
