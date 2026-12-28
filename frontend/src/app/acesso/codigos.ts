import { Component, computed, input, output, signal } from '@angular/core';

/** Códigos de recuperação. Só aparecem aqui: o servidor não consegue mostrá-los de novo. */
@Component({
  selector: 'app-codigos',
  template: `
    <p>Guarde estes códigos fora do celular. Se você perder o app de autenticação, cada um deles serve <strong>uma vez</strong> no lugar do código do app.</p>
    <ul>
      @for (c of codigos(); track c) { <li><code>{{ c }}</code></li> }
    </ul>
    <a class="botao" [href]="arquivo()" download="arcounter-codigos-de-recuperacao.txt">Baixar em um arquivo</a>
    <label class="marcar"><input type="checkbox" [checked]="guardei()" (change)="guardei.set($any($event.target).checked)" />Guardei os códigos. Eles não aparecem de novo.</label>
    <button type="button" class="botao primario" [disabled]="!guardei()" (click)="pronto.emit()">Continuar</button>
  `,
  styles: `
    :host { display: grid; gap: 1.25rem; }
    ul { display: grid; grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr)); gap: 0.5rem; padding: 1rem; background: var(--campo); border-radius: var(--raio); }
    code { font-size: 1.1rem; }
  `,
})
export class Codigos {
  readonly codigos = input.required<string[]>();
  readonly pronto = output<void>();
  protected readonly guardei = signal(false);
  protected readonly arquivo = computed(
    () => `data:text/plain;charset=utf-8,${encodeURIComponent(`Códigos de recuperação do ARCounter. Cada um vale uma vez.\r\n\r\n${this.codigos().join('\r\n')}\r\n`)}`,
  );
}
