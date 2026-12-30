import { Injectable, effect, signal } from '@angular/core';
import { Opcao } from '../comum/seletor';
import { Ordem, diaLocal, normalizar, resumir } from '../modelos';
import { PERIODOS } from '../painel/periodos';

const CHAVE = 'arcounter-filtro-ordens';

const ENTREGAS = {
  '': 'Qualquer data', atrasadas: 'Atrasadas', hoje: 'Hoje', amanha: 'Amanhã', semana: 'Esta semana', proximos: 'Próximos 7 dias', mes: 'Este mês', datas: 'Escolher datas',
};
const ANDAMENTOS = { '': 'Qualquer andamento', lancar: 'Falta lançar', entregar: 'Lançado, falta entregar', entregue: 'Tudo entregue' };
const SEQUENCIAS = {
  recentes: 'Criadas por último', entrega: 'Entrega mais próxima', entregaDepois: 'Entrega mais distante', numero: 'Menor número', numeroMaior: 'Maior número',
  maisItens: 'Mais itens', menosItens: 'Menos itens', maiorValor: 'Maior valor', menorValor: 'Menor valor',
};
const opcoes = <T extends string>(nomes: Record<T, string>) => (Object.keys(nomes) as T[]).map((valor): Opcao<T> => ({ valor, rotulo: nomes[valor] }));
export const OPCOES_ENTREGA = opcoes(ENTREGAS);
export const OPCOES_ANDAMENTO = opcoes(ANDAMENTOS);
export const OPCOES_SEQUENCIA = opcoes(SEQUENCIAS);

const VAZIO = {
  /** Número da ordem, nome ou nick do cliente, ou nome de um item. */
  busca: '',
  entrega: '' as keyof typeof ENTREGAS,
  /** Só valem com "Escolher datas"; vazio não limita. */
  entregaDe: '',
  entregaAte: '',
  sequencia: 'recentes' as keyof typeof SEQUENCIAS,
  andamento: '' as keyof typeof ANDAMENTOS,
  criadaDe: '',
  criadaAte: '',
  /** Em todos os limites, zero é sem limite. O valor é em centavos. */
  itensDe: 0,
  itensAte: 0,
  valorDe: 0,
  valorAte: 0,
};
export type Filtro = typeof VAZIO;

/** O que está escolhido nos filtros das ordens. Sobrevive a abrir uma ordem e voltar. */
@Injectable({ providedIn: 'root' })
export class FiltroOrdens {
  readonly atual = signal<Filtro>(this.ler());

  constructor() {
    effect(() => {
      try {
        sessionStorage.setItem(CHAVE, JSON.stringify(this.atual()));
      } catch {
        // Sem armazenamento, os filtros valem só enquanto a página estiver aberta.
      }
    });
  }

  mudar(mudanca: Partial<Filtro>) {
    this.atual.update((f) => ({ ...f, ...mudanca }));
  }

  /** A sequência continua: ela não esconde nenhuma ordem. */
  limpar() {
    this.atual.update((f) => ({ ...VAZIO, sequencia: f.sequencia }));
  }

  private ler(): Filtro {
    try {
      return { ...VAZIO, ...JSON.parse(sessionStorage.getItem(CHAVE) ?? '{}') };
    } catch {
      return VAZIO;
    }
  }
}

/** Quantos filtros estão ligados: os que ficam sempre à vista e os de "Mais filtros". */
export function contarFiltros(f: Filtro) {
  return {
    visiveis: [f.busca.trim(), f.entrega].filter(Boolean).length,
    outros: [f.andamento, f.criadaDe || f.criadaAte, f.itensDe || f.itensAte, f.valorDe || f.valorAte].filter(Boolean).length,
  };
}

function limitesEntrega({ entrega, entregaDe, entregaAte }: Filtro) {
  if (entrega === 'datas') return [entregaDe, entregaAte];
  if (entrega === 'hoje' || entrega === 'semana' || entrega === 'mes') return PERIODOS[entrega]();
  if (entrega === 'amanha') return [diaLocal(1), diaLocal(1)];
  if (entrega === 'proximos') return [diaLocal(), diaLocal(7)];
  return ['', ''];
}

const entre = <T extends string | number>(valor: T, de: T, ate: T) => (!de || valor >= de) && (!ate || valor <= ate);

export function filtrarOrdens(ordens: Ordem[], f: Filtro): Ordem[] {
  const termo = normalizar(f.busca.trim());
  const numero = /^#?(\d+)$/.exec(termo)?.[1];
  const [de, ate] = limitesEntrega(f);
  const achadas = ordens
    .map((ordem) => ({ ordem, r: resumir(ordem) }))
    .filter(({ ordem, r }) => {
      if (numero ? ordem.id !== Number(numero) : termo) {
        const alvo = normalizar(['ordem ' + ordem.id, ...(ordem.cliente?.nomes ?? []), ...ordem.itens.map((l) => l.nome)].join(' '));
        if (numero || !termo.split(/\s+/).every((p) => alvo.includes(p))) return false;
      }
      if (f.entrega === 'atrasadas' && !r.atrasada) return false;
      if (f.andamento === 'lancar' && r.concluidos >= r.total) return false;
      if (f.andamento === 'entregar' && r.concluidos <= r.entregue) return false;
      if (f.andamento === 'entregue' && (!r.total || r.entregue < r.total)) return false;
      return (
        entre(ordem.dataPrevista, de, ate) && entre(ordem.dataCriacao, f.criadaDe, f.criadaAte) &&
        entre(r.total, f.itensDe, f.itensAte) && entre(r.valorTotal, f.valorDe, f.valorAte)
      );
    });
  type Achada = (typeof achadas)[number];
  const comparar: Record<Exclude<Filtro['sequencia'], 'recentes'>, (a: Achada, b: Achada) => number> = {
    entrega: (a, b) => a.ordem.dataPrevista.localeCompare(b.ordem.dataPrevista),
    entregaDepois: (a, b) => b.ordem.dataPrevista.localeCompare(a.ordem.dataPrevista),
    numero: (a, b) => a.ordem.id - b.ordem.id,
    numeroMaior: (a, b) => b.ordem.id - a.ordem.id,
    maisItens: (a, b) => b.r.total - a.r.total,
    menosItens: (a, b) => a.r.total - b.r.total,
    maiorValor: (a, b) => b.r.valorTotal - a.r.valorTotal,
    menorValor: (a, b) => a.r.valorTotal - b.r.valorTotal,
  };
  // O servidor já manda as criadas por último primeiro.
  if (f.sequencia !== 'recentes') achadas.sort(comparar[f.sequencia]);
  return achadas.map((a) => a.ordem);
}
