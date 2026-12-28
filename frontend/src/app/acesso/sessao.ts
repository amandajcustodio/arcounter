import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { CanActivateChildFn, Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Identidade, SituacaoAcesso } from '../modelos';

const DONO = 'arcounter-usuario';

/** Quem está usando o sistema. A sessão em si fica em um cookie que esta página não consegue ler. */
@Injectable({ providedIn: 'root' })
export class Sessao {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);
  /** O nome de quem entrou e já ligou o app. */
  readonly usuario = signal<string | null>(null);

  async conferir(): Promise<SituacaoAcesso | null> {
    const resposta = await this.avisos.tentar(this.api.situacaoAcesso());
    if (!resposta) return null;
    const { nome, email, faltaApp } = resposta.valor;
    if (nome && email && !faltaApp) this.lembrar({ nome, email });
    else this.usuario.set(null);
    return resposta.valor;
  }

  /** O rascunho da ordem fica nesta aba para quem volta a entrar, mas some se for outra pessoa. */
  lembrar({ nome, email }: Identidade) {
    if (sessionStorage.getItem(DONO) !== email) sessionStorage.clear();
    sessionStorage.setItem(DONO, email);
    this.usuario.set(nome);
  }

  async sair() {
    if (!(await this.avisos.tentar(this.api.sair()))) return;
    sessionStorage.clear();
    // Recarrega a página, para nada do que foi visto continuar na memória.
    location.assign('/entrar');
  }
}

export const exigirLogin: CanActivateChildFn = async (_rota, estado) => {
  const [sessao, router] = [inject(Sessao), inject(Router)];
  if (sessao.usuario() || ((await sessao.conferir()) && sessao.usuario())) return true;
  return router.createUrlTree(['/entrar'], { queryParams: estado.url === '/painel' ? {} : { voltar: estado.url } });
};

/** A sessão venceu ou foi encerrada em outro lugar: volta para o login. */
export const aoPerderSessao: HttpInterceptorFn = (pedido, seguir) => {
  const [sessao, router] = [inject(Sessao), inject(Router)];
  return seguir(pedido).pipe(
    catchError((erro: unknown) => {
      if (erro instanceof HttpErrorResponse && erro.status === 401 && sessao.usuario()) {
        sessao.usuario.set(null);
        router.navigate(['/entrar'], { queryParams: { voltar: router.url } });
      }
      return throwError(() => erro);
    }),
  );
};
