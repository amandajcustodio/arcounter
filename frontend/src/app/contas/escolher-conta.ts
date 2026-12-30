import { Component, input, output } from '@angular/core';

export interface OpcaoConta {
  /** null é "Sem conta". */
  id: number | null;
  nome: string;
  detalhe: string;
}

let contador = 0;

/** Escolher uma conta do jogo. "valor" fica undefined até a pessoa escolher. */
@Component({
  selector: 'app-escolher-conta',
  template: `
    <fieldset [disabled]="desativado()">
      <legend>{{ pergunta() }}</legend>
      @for (o of opcoes(); track o.id) {
        <label [class.escolhida]="o.id === valor()">
          <input type="radio" required [name]="grupo" [checked]="o.id === valor()" (change)="mudou.emit(o.id)" />
          <strong>{{ o.nome }}</strong>
          <span>{{ o.detalhe }}</span>
        </label>
      }
      <ng-content />
    </fieldset>
  `,
  styles: `
    fieldset { display: grid; gap: 0.4rem; min-width: 0; margin: 0; padding: 0; border: 0; }
    legend { margin-bottom: 0.3rem; padding: 0; color: var(--apagado); }
    label { display: flex; align-items: center; gap: 0.75rem; min-height: 2.75rem; margin: 0; padding: 0.35rem 0.75rem; color: var(--texto); border: 1px solid var(--borda); border-radius: var(--raio); cursor: pointer; }
    label:hover { border-color: var(--borda-forte); }
    label.escolhida { background: var(--realce); border-color: var(--amarelo); }
    strong { min-width: 0; overflow-wrap: anywhere; }
    span { margin-left: auto; color: var(--apagado); text-align: right; }
  `,
})
export class EscolherConta {
  readonly pergunta = input.required<string>();
  readonly opcoes = input.required<OpcaoConta[]>();
  readonly valor = input.required<number | null | undefined>();
  readonly desativado = input(false);
  readonly mudou = output<number | null>();
  protected readonly grupo = `conta-${++contador}`;
}
