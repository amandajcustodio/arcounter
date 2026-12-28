import { Opcao } from '../comum/seletor';
import { Bloco, LinhaPainel, MedidaPainel } from '../modelos';

/** "id" só vale na tela, para o Angular reconhecer cada um; não é gravado. */
export type BlocoTela = Bloco & { id: number };
export type LinhaTela = Omit<LinhaPainel, 'blocos'> & { id: number; blocos: BlocoTela[] };

export const MAX_COLUNAS = 6;

interface Dado {
  nome: string;
  grupo: string;
  unidade: 'valor' | 'itens' | 'ordens';
  /** Só nas proporções: as medidas que formam a parte feita e o total. */
  proporcao?: { feito: MedidaPainel; total: MedidaPainel[] };
  /** Uma ordem tem vários itens, então contar ordens por item somaria a mesma mais de uma vez. */
  semItem?: true;
}

const NO_PERIODO = 'Itens no período';
const DAS_ORDENS = 'Ordens criadas no período';

export const DADOS: Record<string, Dado> = {
  lancadosValor: { nome: 'Valor dos itens lançados', grupo: NO_PERIODO, unidade: 'valor' },
  fabricadosValor: { nome: 'Valor dos itens fabricados', grupo: NO_PERIODO, unidade: 'valor' },
  entreguesValor: { nome: 'Valor dos itens entregues', grupo: NO_PERIODO, unidade: 'valor' },
  lancadosQuantidade: { nome: 'Itens lançados', grupo: NO_PERIODO, unidade: 'itens' },
  fabricadosQuantidade: { nome: 'Itens fabricados', grupo: NO_PERIODO, unidade: 'itens' },
  entreguesQuantidade: { nome: 'Itens entregues', grupo: NO_PERIODO, unidade: 'itens' },
  ordensQuantidade: { nome: 'Ordens criadas', grupo: DAS_ORDENS, unidade: 'ordens', semItem: true },
  ordensValor: { nome: 'Valor total das ordens', grupo: DAS_ORDENS, unidade: 'valor' },
  ordensAtingido: { nome: 'Valor já atingido', grupo: DAS_ORDENS, unidade: 'valor' },
  ordensRestante: { nome: 'Falta nas ordens em andamento', grupo: DAS_ORDENS, unidade: 'valor' },
  ordensConcluidos: { nome: 'Itens concluídos', grupo: DAS_ORDENS, unidade: 'itens' },
  ordensPendentes: { nome: 'Itens pendentes', grupo: DAS_ORDENS, unidade: 'itens' },
  progressoItens: {
    nome: 'Progresso dos itens', grupo: DAS_ORDENS, unidade: 'itens',
    proporcao: { feito: 'ordensConcluidos', total: ['ordensConcluidos', 'ordensPendentes'] },
  },
  progressoValor: {
    nome: 'Progresso do valor', grupo: DAS_ORDENS, unidade: 'valor',
    proporcao: { feito: 'ordensAtingido', total: ['ordensValorValidas'] },
  },
};
export const OPCOES_DADO: Opcao<string>[] = Object.entries(DADOS).map(([valor, d]) => ({ valor, rotulo: d.nome, grupo: d.grupo }));

const TIPOS: Opcao<string>[] = [
  { valor: 'numero', rotulo: 'Número' },
  { valor: 'colunas', rotulo: 'Colunas' },
  { valor: 'linha', rotulo: 'Linha' },
  { valor: 'area', rotulo: 'Área' },
  { valor: 'barras', rotulo: 'Barras' },
  { valor: 'rosca', rotulo: 'Rosca' },
  { valor: 'tabela', rotulo: 'Tabela' },
];
const DIVISOES: Opcao<string>[] = [
  { valor: 'tempo', rotulo: 'Data' },
  { valor: 'status', rotulo: 'Status da ordem' },
  { valor: 'cliente', rotulo: 'Cliente' },
  { valor: 'item', rotulo: 'Item' },
];
const MAIORES = { valor: 'maiores', rotulo: 'Maior primeiro' };
const MENORES = { valor: 'menores', rotulo: 'Menor primeiro' };

const noTempo = (tipo: string) => ['colunas', 'linha', 'area'].includes(tipo);

export const tiposDe = (dado: string) => TIPOS.filter((t) => !DADOS[dado].proporcao || ['numero', 'barras', 'rosca'].includes(t.valor));

/** Vazio quando não há o que dividir. */
export function divisoesDe({ dado, tipo }: Bloco) {
  if (tipo === 'numero' || DADOS[dado].proporcao) return [];
  return DIVISOES.filter((d) => {
    if (d.valor === 'item' && DADOS[dado].semItem) return false;
    return tipo === 'tabela' || noTempo(tipo) === (d.valor === 'tempo');
  });
}

export function ordensDe({ tipo, por }: Bloco): Opcao<string>[] {
  if (!por) return [];
  if (por === 'status') return [{ valor: 'etapas', rotulo: 'Por etapa' }, MAIORES, MENORES];
  if (por !== 'tempo') return [MAIORES, MENORES, { valor: 'nome', rotulo: 'Por nome' }];
  const datas = [{ valor: 'antigos', rotulo: 'Mais antigo primeiro' }, { valor: 'recentes', rotulo: 'Mais recente primeiro' }];
  // Uma linha liga pontos vizinhos no tempo; fora da sequência das datas, mostraria uma tendência que não existe.
  return tipo === 'linha' || tipo === 'area' ? datas : [...datas, MAIORES, MENORES];
}

/** Troca pela primeira opção o que não combina com o resto. O dado precisa existir. */
export function ajustar<T extends Bloco>(bloco: T): T {
  const valido = (opcoes: Opcao<string>[], valor: string) => (opcoes.find((o) => o.valor === valor) ?? opcoes[0])?.valor ?? '';
  const b = { ...bloco };
  b.tipo = valido(tiposDe(b.dado), b.tipo);
  b.por = valido(divisoesDe(b), b.por);
  b.ordem = valido(ordensDe(b), b.ordem);
  return b;
}

export function tituloDe({ dado, por }: Bloco) {
  return DADOS[dado].nome + ({ status: ' por status', cliente: ' por cliente', item: ' por item' }[por] ?? '');
}

const bloco = (dado: string, tipo = 'numero', por = ''): Bloco => ({ dado, tipo, por, ordem: '' });
const PADRAO: LinhaPainel[] = [
  { colunas: 4, blocos: [bloco('lancadosValor'), bloco('fabricadosValor'), bloco('entreguesValor'), bloco('ordensValor')] },
  { colunas: 4, blocos: [bloco('ordensAtingido'), bloco('ordensRestante'), bloco('ordensConcluidos'), bloco('ordensPendentes')] },
  { colunas: 2, blocos: [bloco('lancadosQuantidade', 'colunas'), bloco('lancadosValor', 'colunas')] },
  { colunas: 3, blocos: [bloco('ordensQuantidade', 'barras', 'status'), bloco('progressoItens', 'barras'), bloco('progressoValor', 'barras')] },
];

let ultimoId = 0;
export const novoId = () => ++ultimoId;

/** Descarta os dados que não existem mais e acerta o que não combina, para um arranjo antigo continuar servindo. */
export const paraTela = (gravado: LinhaPainel[] | null): LinhaTela[] =>
  (gravado ?? PADRAO).map((l) => ({
    id: novoId(),
    colunas: l.colunas,
    blocos: l.blocos.filter((b) => Object.hasOwn(DADOS, b.dado)).map((b) => ({ ...ajustar(b), id: novoId() })),
  }));

export const paraGravar = (linhas: LinhaTela[]): LinhaPainel[] =>
  linhas.map(({ colunas, blocos }) => ({ colunas, blocos: blocos.map(({ dado, tipo, por, ordem }) => ({ dado, tipo, por, ordem })) }));
