export interface Item {
  id: number;
  nome: string;
  categoria: string;
  valorVenda: number;
  /** Endereço da foto. */
  foto: string | null;
}

export interface Entrega {
  id: number;
  quantidade: number;
  /** Data e hora em ISO (UTC). */
  data: string;
}

/** Um item dentro de uma ordem de serviço. */
export interface LinhaOrdem {
  id: number;
  itemId: number;
  nome: string;
  categoria: string;
  foto: string | null;
  valorVenda: number;
  quantidade: number;
  entregue: number;
  restante: number;
  entregas: Entrega[];
}

export interface Ordem {
  id: number;
  /** AAAA-MM-DD */
  dataCriacao: string;
  /** AAAA-MM-DD */
  dataPrevista: string;
  itens: LinhaOrdem[];
}

export interface NovaLinha {
  itemId: number;
  quantidade: number;
}

export interface ResumoOrdem {
  meta: number;
  entregue: number;
  percentual: number;
  valorMeta: number;
  valorEntregue: number;
  situacao: 'concluida' | 'atrasada' | 'andamento';
}

export const ROTULO_SITUACAO = {
  concluida: 'Concluída',
  atrasada: 'Atrasada',
  andamento: 'Em andamento',
} as const;

export function resumir(ordem: Ordem): ResumoOrdem {
  const somar = (fn: (l: LinhaOrdem) => number) => ordem.itens.reduce((s, l) => s + fn(l), 0);
  const meta = somar((l) => l.quantidade);
  const entregue = somar((l) => l.entregue);
  const concluida = meta > 0 && entregue === meta;
  return {
    meta,
    entregue,
    percentual: meta ? Math.floor((entregue / meta) * 100) : 0,
    valorMeta: somar((l) => l.quantidade * l.valorVenda),
    valorEntregue: somar((l) => l.entregue * l.valorVenda),
    situacao: concluida ? 'concluida' : ordem.dataPrevista < diaLocal() ? 'atrasada' : 'andamento',
  };
}

/** Dia no fuso do computador (AAAA-MM-DD), com deslocamento opcional em dias. */
export function diaLocal(somarDias = 0): string {
  const data = new Date();
  data.setDate(data.getDate() + somarDias);
  return paraCampoDataHora(data).slice(0, 10);
}

/** Formato do campo datetime-local, no fuso do computador. */
export function paraCampoDataHora(valor: Date | string): string {
  const data = new Date(valor);
  const doisDigitos = (n: number) => String(n).padStart(2, '0');
  return (
    `${data.getFullYear()}-${doisDigitos(data.getMonth() + 1)}-${doisDigitos(data.getDate())}` +
    `T${doisDigitos(data.getHours())}:${doisDigitos(data.getMinutes())}`
  );
}
