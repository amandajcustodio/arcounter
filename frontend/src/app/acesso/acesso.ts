import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Janela } from '../comum/janela';
import { ContaAcesso, DadosAutenticador, EnvioConvite, Identidade, UsuarioAcesso } from '../modelos';
import { Autenticador } from './autenticador';
import { Codigos } from './codigos';
import { Sessao } from './sessao';

/** O próprio login e, para o administrador, os outros usuários. */
@Component({
  selector: 'app-acesso',
  imports: [DatePipe, Janela, Autenticador, Codigos],
  template: `
    <div class="cabecalho">
      <h1>Acesso</h1>
      <button type="button" class="botao" (click)="sessao.sair()">Sair</button>
    </div>
    @if (conta(); as c) {
      @if (!c.confirmada) {
        <section class="cartao confirmar">
          <h2>Confirme que é você</h2>
          <p class="ajuda">Para mudar senha, app ou usuários, informe sua senha e um código novo do app. Vale por 10 minutos.</p>
          <form class="formulario" (submit)="$event.preventDefault(); confirmar()">
            <input type="text" hidden autocomplete="username" [value]="c.email" />
            <div class="dupla">
              <div>
                <label for="senha">Senha</label>
                <input id="senha" type="password" required autocomplete="current-password" [value]="senha()" (input)="senha.set($any($event.target).value)" />
              </div>
              <div>
                <label for="codigo">Código do app ou de recuperação</label>
                <input id="codigo" required autocomplete="one-time-code" [value]="codigo()" (input)="codigo.set($any($event.target).value)" />
              </div>
            </div>
            <div><button type="submit" class="botao primario" [disabled]="ocupado()">Confirmar</button></div>
          </form>
        </section>
      }
      <section class="cartao">
        <h2>{{ c.nome }}</h2>
        <p>{{ c.email }}</p>
        <p class="ajuda">
          {{ c.codigosRestantes === 1 ? 'Resta 1 código' : 'Restam ' + c.codigosRestantes + ' códigos' }} de recuperação.
          @if (c.codigosRestantes < 3) { Para receber outros 8, troque o app de autenticação; pode ser no mesmo celular. }
        </p>
        <div class="acoes">
          <button type="button" class="botao" [disabled]="!c.confirmada" (click)="trocandoSenha.set(true)">Trocar senha</button>
          <button type="button" class="botao" [disabled]="!c.confirmada || ocupado()" (click)="prepararApp()">Trocar app de autenticação</button>
        </div>
      </section>
      @if (c.administrador) {
        <section class="cartao">
          <h2>Usuários</h2>
          <p class="ajuda">Cada usuário tem as próprias ordens, clientes, contas, preços e catálogo. Ninguém vê os dados do outro, nem você.</p>
          <ul>
            @for (u of c.usuarios; track u.id) {
              <li>
                <span>
                  <strong>{{ u.nome }}</strong>{{ u.voce ? ' (você)' : '' }}
                  <span class="tipo">{{ u.email }} · {{ u.ativo ? 'desde ' + (u.criadoEm | date: 'dd/MM/yyyy') : 'ainda não ativou o acesso' }}</span>
                </span>
                @if (!u.voce) {
                  <span class="acoes">
                    <button type="button" class="link" [disabled]="!c.confirmada || ocupado()" [attr.aria-label]="'Novo link para ' + u.nome" (click)="refazer(u)">Novo link</button>
                    <button type="button" class="link perigo" [disabled]="!c.confirmada || ocupado()" [attr.aria-label]="'Excluir ' + u.nome" (click)="excluir(u)">Excluir</button>
                  </span>
                }
              </li>
            }
          </ul>
          <button type="button" class="botao" [disabled]="!c.confirmada || ocupado()" (click)="criando.set(true)">Adicionar usuário</button>
        </section>
      }
    } @else {
      <p class="vazio">Carregando…</p>
    }

    @if (criando()) {
      <app-janela titulo="Adicionar usuário" (fechou)="criando.set(false)">
        <form class="formulario" (submit)="$event.preventDefault(); criar({ nome: nome.value, email: email.value })">
          <div>
            <label for="nome">Nome</label>
            <input #nome id="nome" required minlength="3" maxlength="100" autocomplete="off" />
          </div>
          <div>
            <label for="email">E-mail</label>
            <input #email id="email" type="email" required maxlength="200" autocomplete="off" />
          </div>
          <p class="ajuda">A pessoa começa com o catálogo do jogo e nenhuma ordem. Ela recebe um link para criar a senha.</p>
          <div class="rodape-janela"><button type="submit" class="botao primario" [disabled]="ocupado()">Adicionar</button></div>
        </form>
      </app-janela>
    }
    @if (convite(); as link) {
      <app-janela titulo="Envie este link" (fechou)="convite.set('')">
        <p>O sistema não enviou o e-mail. Mande este link só para a pessoa: com ele, ela cria a senha. Vale uma vez, por 7 dias, e não aparece de novo.</p>
        <input class="dica" readonly aria-label="Link para criar a senha" [value]="link" (focus)="$any($event.target).select()" />
        <div class="rodape-janela"><button type="button" class="botao primario" (click)="copiar(link)">Copiar link</button></div>
      </app-janela>
    }
    @if (trocandoSenha()) {
      <app-janela titulo="Trocar senha" (fechou)="trocandoSenha.set(false)">
        <form class="formulario" (submit)="$event.preventDefault(); trocarSenha(n.value, r.value)">
          <div>
            <label for="nova">Nova senha, com pelo menos 10 caracteres</label>
            <input #n id="nova" type="password" required minlength="10" maxlength="200" autocomplete="new-password" />
          </div>
          <div>
            <label for="repetida">Repita a nova senha</label>
            <input #r id="repetida" type="password" required autocomplete="new-password" />
          </div>
          <p class="ajuda">Seus outros aparelhos vão precisar entrar de novo.</p>
          <div class="rodape-janela"><button type="submit" class="botao primario" [disabled]="ocupado()">Salvar senha</button></div>
        </form>
      </app-janela>
    }
    @if (autenticador(); as a) {
      <app-janela titulo="Trocar app de autenticação" (fechou)="autenticador.set(null)">
        <app-autenticador [dados]="a" [ocupado]="ocupado()" (confirmou)="trocarApp($event)" />
        <p class="ajuda dica">Ao confirmar, o app anterior e os códigos de recuperação antigos param de valer.</p>
      </app-janela>
    }
    @if (codigos(); as lista) {
      <app-janela titulo="Novos códigos de recuperação" (fechou)="codigos.set(null)">
        <app-codigos [codigos]="lista" (pronto)="codigos.set(null)" />
      </app-janela>
    }
  `,
  styles: `
    .confirmar { border: 1px solid var(--amarelo); }
    section .formulario, section .acoes, section > .botao { margin-top: 1rem; }
    ul { margin-top: 0.5rem; }
    li .tipo { display: block; }
    li .acoes { margin: 0; flex-wrap: nowrap; }
    li { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 0.5rem 0; border-bottom: 1px solid var(--borda); }
  `,
})
export class AcessoPagina {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);
  protected readonly sessao = inject(Sessao);

  protected readonly conta = signal<ContaAcesso | null>(null);
  protected readonly senha = signal('');
  protected readonly codigo = signal('');
  protected readonly ocupado = signal(false);
  protected readonly convite = signal('');
  protected readonly criando = signal(false);
  protected readonly trocandoSenha = signal(false);
  protected readonly autenticador = signal<DadosAutenticador | null>(null);
  protected readonly codigos = signal<string[] | null>(null);

  constructor() {
    this.carregar();
  }

  private async carregar() {
    const resposta = await this.avisos.tentar(this.api.contaAcesso());
    if (resposta) this.conta.set(resposta.valor);
  }

  protected async confirmar() {
    const resposta = await this.esperar(this.api.confirmarAcesso({ senha: this.senha(), codigo: this.codigo() }));
    this.codigo.set('');
    if (!resposta) return;
    this.senha.set('');
    this.conta.set(resposta.valor);
  }

  protected async criar(dados: Identidade) {
    const resposta = await this.esperar(this.api.criarUsuario(dados));
    if (!resposta) return;
    this.criando.set(false);
    this.conta.set(resposta.valor.conta);
    this.entregar(resposta.valor);
  }

  /** A senha e o app atuais da pessoa continuam valendo até ela usar o link. */
  protected async refazer(usuario: UsuarioAcesso) {
    const sim = await this.avisos.confirmar(
      `Criar um link novo para ${usuario.nome}?`,
      'Serve para quem ainda não ativou o acesso ou perdeu o celular e os códigos. O link anterior deixa de valer, e os dados da pessoa continuam.',
      'Criar link',
    );
    if (!sim) return;
    const resposta = await this.esperar(this.api.refazerConvite(usuario.id));
    if (resposta) this.entregar(resposta.valor);
  }

  private entregar({ enviadoPara, convite }: EnvioConvite) {
    if (enviadoPara) this.avisos.mostrar(`Link enviado para ${enviadoPara}.`);
    else this.convite.set(`${location.origin}/entrar#convite=${convite}`);
  }

  protected async copiar(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      this.avisos.mostrar('Link copiado.');
    } catch {
      this.avisos.mostrar('Não deu para copiar. Selecione o link e copie.', true);
    }
  }

  protected async trocarSenha(nova: string, repetida: string) {
    if (nova !== repetida) return this.avisos.mostrar('As duas senhas não são iguais.', true);
    if (!(await this.esperar(this.api.trocarSenha(nova)))) return;
    this.trocandoSenha.set(false);
    this.avisos.mostrar('Senha trocada.');
  }

  protected async prepararApp() {
    const resposta = await this.esperar(this.api.prepararAutenticador());
    if (resposta) this.autenticador.set(resposta.valor);
  }

  protected async trocarApp(codigo: string) {
    const resposta = await this.esperar(this.api.trocarAutenticador({ segredo: this.autenticador()!.segredo, codigo }));
    if (!resposta) return;
    this.autenticador.set(null);
    this.codigos.set(resposta.valor.codigos);
    await this.carregar();
  }

  protected async excluir(usuario: UsuarioAcesso) {
    const sim = await this.avisos.confirmar(`Excluir ${usuario.nome} e todos os dados?`, 'As ordens, os clientes, as contas, os preços e os backups dessa pessoa são apagados para sempre. Se ela só perdeu o celular, use "Novo link".');
    if (!sim) return;
    const resposta = await this.esperar(this.api.excluirUsuario(usuario.id));
    if (resposta) this.conta.set(resposta.valor);
  }

  private async esperar<T>(chamada: Promise<T>) {
    this.ocupado.set(true);
    const resposta = await this.avisos.tentar(chamada);
    this.ocupado.set(false);
    // Passaram os 10 minutos da confirmação: a tela volta a pedir a senha.
    if (!resposta) await this.carregar();
    return resposta;
  }
}
