import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, signal } from '@angular/core';

interface Mensagem {
  texto: string;
  erro: boolean;
}

interface Pergunta {
  titulo: string;
  detalhe: string;
  acao: string;
  responder: (sim: boolean) => void;
}

@Injectable({ providedIn: 'root' })
export class Avisos {
  readonly mensagem = signal<Mensagem | null>(null);
  readonly pergunta = signal<Pergunta | null>(null);
  private temporizador?: ReturnType<typeof setTimeout>;

  mostrar(texto: string, erro = false) {
    clearTimeout(this.temporizador);
    this.mensagem.set({ texto, erro });
    this.temporizador = setTimeout(() => this.mensagem.set(null), erro ? 6000 : 3000);
  }

  confirmar(titulo: string, detalhe: string, acao = 'Excluir'): Promise<boolean> {
    return new Promise((resolver) => {
      this.pergunta.set({
        titulo,
        detalhe,
        acao,
        responder: (sim) => {
          this.pergunta.set(null);
          resolver(sim);
        },
      });
    });
  }

  /** Espera a chamada; se falhar, mostra o erro na tela e devolve null. */
  async tentar<T>(chamada: Promise<T>): Promise<{ valor: T } | null> {
    try {
      return { valor: await chamada };
    } catch (erro) {
      const doServidor = erro instanceof HttpErrorResponse ? erro.error?.erro : null;
      this.mostrar(doServidor ?? 'Não foi possível falar com o servidor. Confira se ele está ligado.', true);
      return null;
    }
  }
}
