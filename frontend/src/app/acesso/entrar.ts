import { Component, ElementRef, OnInit, effect, inject, input, signal, viewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { DadosAutenticador, Identidade, SituacaoAcesso } from '../modelos';
import { Autenticador } from './autenticador';
import { Codigos } from './codigos';
import { Sessao } from './sessao';

/** Entrar, ou ativar o acesso com o link recebido. */
@Component({
  selector: 'app-entrar',
  imports: [Autenticador, Codigos],
  template: `
    @if (situacao(); as s) {
      <section class="cartao">
        @if (codigos(); as c) {
          <h1>Códigos de recuperação</h1>
          <app-codigos [codigos]="c" (pronto)="seguir()" />
        } @else if (autenticador(); as a) {
          <h1>Ligue o app de autenticação</h1>
          <p>Sua senha já vale. Falta esta etapa, que protege a conta mesmo que alguém descubra a senha.</p>
          <app-autenticador [dados]="a" [ocupado]="ocupado()" (confirmou)="ligarApp($event)" />
          <button type="button" class="link" (click)="sessao.sair()">Sair e terminar depois</button>
        } @else if (pessoa(); as p) {
          <h1>Olá, {{ p.nome }}</h1>
          <p>Crie a senha que você vai usar para entrar com o e-mail <strong>{{ p.email }}</strong>.</p>
          <form class="formulario" (submit)="$event.preventDefault(); ativar()">
            <input type="text" hidden autocomplete="username" [value]="p.email" />
            <div>
              <label for="senha">Senha, com pelo menos 10 caracteres</label>
              <input id="senha" type="password" required minlength="10" maxlength="200" autocomplete="new-password" [value]="senha()" (input)="senha.set($any($event.target).value)" />
            </div>
            <div>
              <label for="repetida">Repita a senha</label>
              <input id="repetida" type="password" required autocomplete="new-password" [value]="repetida()" (input)="repetida.set($any($event.target).value)" />
            </div>
            <button type="submit" class="botao primario" [disabled]="ocupado()">{{ ocupado() ? 'Aguarde…' : 'Criar senha' }}</button>
          </form>
        } @else if (convite()) {
          <h1>Não deu para abrir o link</h1>
          <p>Se ele já foi usado, passou dos 7 dias ou foi trocado por outro, peça um novo a quem enviou.</p>
          <a href="/entrar">Já tenho senha: entrar</a>
        } @else if (s.fechado) {
          <h1>Acesso ainda não ativado</h1>
          <p>Abra o link que você recebeu para criar sua senha. Até lá, ninguém entra.</p>
        } @else if (s.primeiro) {
          <h1>Crie o primeiro usuário</h1>
          <p>Ele fica com tudo o que já está cadastrado neste computador.</p>
          <form class="formulario" (submit)="$event.preventDefault(); criarPrimeiro()">
            <div>
              <label for="nome">Nome</label>
              <input id="nome" required minlength="3" maxlength="100" autocomplete="name" [value]="nome()" (input)="nome.set($any($event.target).value)" />
            </div>
            <div>
              <label for="email">E-mail</label>
              <input id="email" type="email" required maxlength="200" autocomplete="email" [value]="email()" (input)="email.set($any($event.target).value)" />
            </div>
            <button type="submit" class="botao primario" [disabled]="ocupado()">Continuar</button>
          </form>
        } @else {
          <h1>Entrar</h1>
          <form class="formulario" (submit)="$event.preventDefault(); entrar()">
            @if (pedeCodigo()) {
              <p>{{ email() }}</p>
              <div>
                <label for="codigo">{{ recuperando() ? 'Código de recuperação' : 'Código do app de autenticação' }}</label>
                <input #campo id="codigo" required autocomplete="one-time-code" autocapitalize="characters" [attr.inputmode]="recuperando() ? 'text' : 'numeric'"
                  [value]="codigo()" (input)="codigo.set($any($event.target).value)" />
                <button type="button" class="link" (click)="recuperando.set(!recuperando()); codigo.set('')">{{ recuperando() ? 'Usar o código do app' : 'Estou sem o app' }}</button>
              </div>
            } @else {
              <div>
                <label for="email">E-mail</label>
                <input id="email" type="email" required autocomplete="username" [value]="email()" (input)="email.set($any($event.target).value)" />
              </div>
              <div>
                <label for="senha">Senha</label>
                <input id="senha" type="password" required autocomplete="current-password" [value]="senha()" (input)="senha.set($any($event.target).value)" />
              </div>
            }
            <button type="submit" class="botao primario" [disabled]="ocupado()">{{ ocupado() ? 'Aguarde…' : pedeCodigo() ? 'Entrar' : 'Continuar' }}</button>
            @if (pedeCodigo()) { <button type="button" class="link" (click)="pedeCodigo.set(false); codigo.set('')">Voltar</button> }
          </form>
        }
      </section>
    } @else {
      <p class="vazio">Carregando…</p>
    }
  `,
  styles: `
    section { width: min(28rem, 100%); margin: 2rem auto; }
    h1 { margin-bottom: 1.25rem; }
    h1 + p { margin-bottom: 1.25rem; }
    app-autenticador + .link { margin-top: 0.75rem; }
  `,
})
export class EntrarPagina implements OnInit {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);
  protected readonly sessao = inject(Sessao);
  private readonly campo = viewChild<ElementRef<HTMLInputElement>>('campo');

  /** Página que a pessoa queria abrir: /entrar?voltar=/ordens/5 */
  readonly voltar = input<string>();
  /** Vem depois do # do endereço, que o navegador não envia ao servidor. */
  protected readonly convite = signal(new URLSearchParams(inject(ActivatedRoute).snapshot.fragment ?? '').get('convite'));
  /** De quem é o link. */
  protected readonly pessoa = signal<Identidade | null>(null);

  protected readonly situacao = signal<SituacaoAcesso | null>(null);
  protected readonly nome = signal('');
  protected readonly email = signal('');
  protected readonly senha = signal('');
  protected readonly repetida = signal('');
  protected readonly codigo = signal('');
  protected readonly pedeCodigo = signal(false);
  protected readonly recuperando = signal(false);
  protected readonly ocupado = signal(false);
  protected readonly autenticador = signal<DadosAutenticador | null>(null);
  protected readonly codigos = signal<string[] | null>(null);

  constructor() {
    effect(() => this.campo()?.nativeElement.focus());
  }

  async ngOnInit() {
    const situacao = await this.sessao.conferir();
    if (situacao && this.convite()) await this.abrirConvite();
    else if (situacao?.faltaApp) await this.prepararApp();
    else if (situacao?.nome) return this.seguir();
    this.situacao.set(situacao);
  }

  private async abrirConvite() {
    this.pessoa.set((await this.esperar(this.api.lerConvite(this.convite()!)))?.valor ?? null);
  }

  protected async criarPrimeiro() {
    const resposta = await this.esperar(this.api.criarPrimeiro({ nome: this.nome(), email: this.email() }));
    if (!resposta) return;
    this.convite.set(resposta.valor.convite);
    await this.abrirConvite();
  }

  protected async entrar() {
    const resposta = await this.esperar(this.api.entrar({ email: this.email(), senha: this.senha(), codigo: this.codigo() }));
    if (!resposta) return this.codigo.set('');
    if ('pedeCodigo' in resposta.valor) return this.pedeCodigo.set(true);
    if (resposta.valor.faltaApp) return this.prepararApp();
    this.sessao.lembrar(resposta.valor);
    this.seguir();
  }

  /** Cria a senha. A partir daqui a pessoa já entrou, e pode terminar o resto depois. */
  protected async ativar() {
    if (this.senha() !== this.repetida()) return this.avisos.mostrar('As duas senhas não são iguais.', true);
    if (!(await this.esperar(this.api.ativarAcesso({ convite: this.convite()!, senha: this.senha() })))) return;
    // Tira do endereço o link já usado: recarregar a página continua daqui.
    history.replaceState(null, '', '/entrar');
    await this.prepararApp();
  }

  private async prepararApp() {
    const resposta = await this.esperar(this.api.prepararAutenticador());
    if (resposta) this.autenticador.set(resposta.valor);
  }

  protected async ligarApp(codigo: string) {
    const resposta = await this.esperar(this.api.trocarAutenticador({ segredo: this.autenticador()!.segredo, codigo }));
    if (!resposta) return;
    this.codigos.set(resposta.valor.codigos);
    await this.sessao.conferir();
  }

  /** Recarrega a página, para nada de quem usou antes continuar na memória. */
  protected seguir() {
    const voltar = this.voltar();
    location.assign(voltar && /^\/(?![/\\]|entrar)/.test(voltar) ? voltar : '/painel');
  }

  private async esperar<T>(chamada: Promise<T>) {
    this.ocupado.set(true);
    const resposta = await this.avisos.tentar(chamada);
    this.ocupado.set(false);
    return resposta;
  }
}
