import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Janela } from '../comum/janela';
import { Conta } from '../modelos';

/** Cadastrar ou editar uma conta do jogo. */
@Component({
  selector: 'app-form-conta',
  imports: [Janela],
  template: `
    <app-janela [titulo]="conta() ? 'Editar conta' : 'Nova conta'" (fechou)="fechou.emit()">
      <form class="formulario" (submit)="$event.preventDefault(); salvar()">
        <div>
          <label for="conta-nome">Nome</label>
          <input id="conta-nome" required maxlength="100" autocomplete="off" [value]="nome()" (input)="nome.set($any($event.target).value)" />
        </div>
        <div>
          <label for="conta-plataforma">Plataforma</label>
          <input id="conta-plataforma" required maxlength="100" autocomplete="off" list="plataformas" placeholder="Steam, PlayStation…" [value]="plataforma()" (input)="plataforma.set($any($event.target).value)" />
          <datalist id="plataformas"><option value="Steam"></option><option value="Epic Games"></option><option value="PlayStation"></option><option value="Xbox"></option></datalist>
        </div>
        <div>
          <label for="conta-email">E-mail (opcional)</label>
          <input id="conta-email" type="email" maxlength="200" autocomplete="off" [value]="email()" (input)="email.set($any($event.target).value)" />
        </div>
        <div class="rodape-janela">
          <button type="submit" class="botao primario" [disabled]="salvando() || !nome().trim() || !plataforma().trim()">{{ salvando() ? 'Salvando…' : 'Salvar conta' }}</button>
        </div>
      </form>
    </app-janela>
  `,
})
export class FormConta implements OnInit {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);

  /** Sem conta, cadastra uma nova. */
  readonly conta = input<Conta | null>(null);
  readonly salvou = output<Conta>();
  readonly fechou = output<void>();

  protected readonly nome = signal('');
  protected readonly plataforma = signal('');
  protected readonly email = signal('');
  protected readonly salvando = signal(false);

  ngOnInit() {
    const conta = this.conta();
    if (!conta) return;
    this.nome.set(conta.nome);
    this.plataforma.set(conta.plataforma);
    this.email.set(conta.email);
  }

  protected async salvar() {
    const dados = { nome: this.nome(), plataforma: this.plataforma(), email: this.email() };
    const conta = this.conta();
    this.salvando.set(true);
    const resposta = await this.avisos.tentar(conta ? this.api.editarConta(conta.id, dados) : this.api.criarConta(dados));
    this.salvando.set(false);
    if (!resposta) return;
    this.avisos.mostrar(conta ? 'Conta atualizada.' : 'Conta cadastrada.');
    this.salvou.emit(resposta.valor);
  }
}
