import { Item, MaterialReceita } from '../modelos';

export interface Etapa {
  nome: string;
  materiais: MaterialReceita[];
}

/**
 * O que cada nível gasta, do primeiro até o item. É a mesma regra do servidor (abrirReceita, em materiais.js):
 * uma arma usada como material é aberta no que ela gasta; o resto fica como está. Um ciclo não é seguido.
 */
export function etapasDaReceita(itens: Map<number, Item>, nome: string, receita: MaterialReceita[], caminho: number[], vezes = 1): Etapa[] {
  const antes: Etapa[] = [];
  const materiais: MaterialReceita[] = [];
  for (const m of receita) {
    const item = itens.get(m.itemId ?? -1);
    const quantidade = (m.quantidade || 0) * vezes;
    if (item?.categoria === 'Armas' && item.composicao.length && !caminho.includes(item.id)) {
      antes.push(...etapasDaReceita(itens, item.nome, item.composicao, [...caminho, item.id], quantidade));
    } else {
      materiais.push({ itemId: m.itemId, nome: item?.nome ?? m.nome, quantidade });
    }
  }
  return [...antes, { nome, materiais }];
}

export function somarEtapas(etapas: Etapa[]): MaterialReceita[] {
  const soma = new Map<number | string, MaterialReceita>();
  for (const m of etapas.flatMap((e) => e.materiais)) {
    const chave = m.itemId ?? m.nome;
    soma.set(chave, { ...m, quantidade: m.quantidade + (soma.get(chave)?.quantidade ?? 0) });
  }
  return [...soma.values()];
}
