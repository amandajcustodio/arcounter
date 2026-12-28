import { Component, input, output, signal } from '@angular/core';
import { DadosAutenticador } from '../modelos';

/** Liga a conta a um app de autenticação: QR code, chave para digitar e o primeiro código. */
@Component({
  selector: 'app-autenticador',
  template: `
    <form class="formulario" (submit)="$event.preventDefault(); confirmou.emit(codigo())">
      <ol>
        <li>Abra um app de autenticação no celular, como Google Authenticator, Microsoft Authenticator ou Authy.</li>
        <li>No app, adicione uma conta e aponte a câmera para este código.</li>
      </ol>
      <div class="qr">
        <img [src]="dados().qr" alt="QR code para o app de autenticação" />
        <div>
          <p class="tipo">Está usando este mesmo celular?</p>
          <a [href]="dados().uri">Abrir no app de autenticação</a>
          <p class="tipo">Ou digite esta chave no app:</p>
          <code>{{ emGrupos(dados().segredo) }}</code>
        </div>
      </div>
      <div>
        <label for="codigo-novo">Código de 6 números que aparece no app</label>
        <input id="codigo-novo" required inputmode="numeric" autocomplete="one-time-code" maxlength="7" [value]="codigo()" (input)="codigo.set($any($event.target).value)" />
      </div>
      <button type="submit" class="botao primario" [disabled]="ocupado() || codigo().replaceAll(' ', '').length !== 6">{{ ocupado() ? 'Conferindo…' : 'Confirmar código' }}</button>
    </form>
  `,
  styles: `
    ol { padding-left: 1.25rem; list-style: decimal; }
    li { padding: 0.15rem 0; }
    .qr { display: flex; flex-wrap: wrap; align-items: center; gap: 1rem 1.25rem; }
    .qr > div { flex: 1 1 11rem; }
    img { width: 12rem; height: 12rem; border-radius: var(--raio); }
    .tipo + a { display: inline-block; margin-bottom: 0.75rem; }
    code { font-size: 1.05rem; overflow-wrap: anywhere; user-select: all; }
  `,
})
export class Autenticador {
  readonly dados = input.required<DadosAutenticador>();
  readonly ocupado = input(false);
  readonly confirmou = output<string>();
  protected readonly codigo = signal('');

  protected emGrupos(chave: string) {
    return chave.match(/.{1,4}/g)!.join(' ');
  }
}
