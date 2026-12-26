import { ATTACHMENT, Arma, Item, normalizar } from '../modelos';

export type Aba = 'armas' | 'attachments' | 'itens' | 'cosmeticos' | 'moedas';
export const ABAS: { id: Aba; nome: string }[] = [
  { id: 'armas', nome: 'Armas' },
  { id: 'attachments', nome: 'Attachments' },
  { id: 'itens', nome: 'Itens' },
  { id: 'moedas', nome: 'Moeda' },
  { id: 'cosmeticos', nome: 'Cosméticos e mobília' },
];

/** O que aparece como uma ficha só: um item, ou uma arma do jogo com todos os níveis. */
export interface Entrada {
  chave: string;
  nome: string;
  tipo: string;
  itens: Item[];
  /** Versão que começa selecionada. */
  sugerido: Item;
}

const DECORATIVO = /^(Cosmético|Mobília|Projeto de mobília|Traje|Cômodo)/;

export function abaDe(i: Item): Aba {
  if (i.categoria === 'Armas') return 'armas';
  if (i.categoria === 'Moeda') return 'moedas';
  if (i.slot || i.subcategoria === ATTACHMENT) return 'attachments';
  return DECORATIVO.test(i.subcategoria ?? '') ? 'cosmeticos' : 'itens';
}

/** Junta os níveis de cada arma e filtra pelo texto. Armas cadastradas à mão continuam separadas. */
export function montarEntradas(itens: Item[], armas: Arma[], busca = ''): Record<Aba, Entrada[]> {
  const palavras = normalizar(busca.trim()).split(/\s+/);
  const abas: Record<Aba, Entrada[]> = { armas: [], attachments: [], itens: [], cosmeticos: [], moedas: [] };
  const grupos = Map.groupBy(itens, (i) => (i.arma && i.jogoId ? `arma-${i.arma}` : `item-${i.id}`));
  for (const [chave, grupo] of grupos) {
    const achados = grupo.filter((i) => {
      const alvo = normalizar(`${i.nome} ${i.nomeEn ?? ''} ${i.subcategoria ?? ''}`);
      return palavras.every((p) => alvo.includes(p));
    });
    if (!achados.length) continue;
    const versoes = grupo.toSorted((a, b) => (a.nivel ?? 0) - (b.nivel ?? 0));
    const candidatas = versoes.filter((i) => achados.includes(i));
    abas[abaDe(grupo[0])].push({
      chave,
      nome: (chave.startsWith('arma-') && armas.find((a) => a.id === grupo[0].arma)?.nome) || grupo[0].nome,
      tipo: grupo[0].subcategoria ?? grupo[0].categoria,
      itens: versoes,
      sugerido: candidatas.find((i) => i.valorVenda) ?? candidatas[0],
    });
  }
  for (const lista of Object.values(abas)) lista.sort((a, b) => a.nome.localeCompare(b.nome));
  return abas;
}

/** A aba escolhida ou, se a busca não achou nada nela, a primeira com resultado. */
export function abaComResultado(entradas: Record<Aba, Entrada[]>, escolhida: Aba): Aba {
  return entradas[escolhida].length ? escolhida : (ABAS.find((a) => entradas[a.id].length)?.id ?? escolhida);
}
