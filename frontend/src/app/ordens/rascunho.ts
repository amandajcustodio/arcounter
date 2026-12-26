import { Injectable, effect, signal } from '@angular/core';
import { NovaLinha } from '../modelos';

const CHAVE = 'arcounter-nova-ordem';
export interface LinhaRascunho {
  chave: number;
  linha: NovaLinha;
}

/** Itens da ordem que ainda não foi criada. Sobrevive a trocar de tela ou recarregar a página. */
@Injectable({ providedIn: 'root' })
export class Rascunho {
  readonly linhas = signal<LinhaRascunho[]>(this.ler());

  constructor() {
    effect(() => {
      try {
        sessionStorage.setItem(CHAVE, JSON.stringify(this.linhas()));
      } catch {
        // Sem armazenamento, o rascunho vale só enquanto a página estiver aberta.
      }
    });
  }

  adicionar(linha: NovaLinha) {
    this.linhas.update((ls) => [...ls, { chave: Math.max(0, ...ls.map((l) => l.chave)) + 1, linha }]);
  }

  mudar(chave: number, linha: NovaLinha) {
    this.linhas.update((ls) => ls.map((l) => (l.chave === chave ? { chave, linha } : l)));
  }

  remover(chave: number) {
    this.linhas.update((ls) => ls.filter((l) => l.chave !== chave));
  }

  private ler(): LinhaRascunho[] {
    try {
      return JSON.parse(sessionStorage.getItem(CHAVE) ?? '[]');
    } catch {
      return [];
    }
  }
}

/** Dá para somar à quantidade em vez de criar outra linha? Só quando não há nada que diferencie as duas. */
export const linhaSimples = (l: { attachments: unknown[]; upgrades: unknown[]; observacao: string }) =>
  !l.attachments.length && !l.upgrades.length && !l.observacao;
