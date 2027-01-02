import { exato } from './comum/reais';

export type Categoria = 'Moeda' | 'Itens' | 'Armas';
export const CATEGORIAS: Categoria[] = ['Moeda', 'Itens', 'Armas'];
export const AMPLIFICADA = 5;
export const ATTACHMENT = 'Attachment';

/** Posição da imagem no quadrado, em porcentagem do lado. */
export interface Enquadramento {
  zoom: number;
  x: number;
  y: number;
}

export interface MaterialReceita {
  itemId: number | null;
  nome: string;
  quantidade: number;
}

/** Todos os valores em dinheiro são em centavos, com até 2 casas: R$ 0,416 são 41.6. */
export interface Item {
  id: number;
  nome: string;
  /** Nome original no jogo; também serve para a busca. */
  nomeEn: string | null;
  categoria: Categoria;
  subcategoria: string | null;
  descricao: string;
  raridade: string | null;
  valorVenda: number;
  /** Preço em moedas dentro do jogo; não é dinheiro. */
  valorJogo: number | null;
  foto: string | null;
  /** A foto foi enviada pelo usuário, no lugar da imagem do jogo. */
  fotoPropria: boolean;
  enquadramento: Enquadramento | null;
  composicao: MaterialReceita[];
  rendimento: number;
  arma: string | null;
  nivel: number | null;
  attachments: number[];
  upgrades: string[];
  slot: string | null;
  armas: string[] | null;
  jogoId: string | null;
  /** Fora do catálogo e da escolha de itens; continua nas ordens e receitas em que já está. */
  oculto: boolean;
}

export interface Backup {
  id: number;
  /** Data e hora em ISO (UTC). */
  criadoEm: string;
  motivo: string;
  itens: number;
}

export interface Upgrade {
  id: string;
  nome: string;
  nomeEn: string;
  descricao: string;
  efeitos: string[];
  pesquisa: string | null;
  materiais: MaterialReceita[];
  requer: string[];
  conflita: string[];
  /** Encaixes que o upgrade impede de usar. */
  bloqueia: string[];
  valor: number;
}

export interface Arma {
  id: string;
  nome: string;
  tipo: string;
  niveis: number[];
  nivelUnico: boolean;
  slots: string[];
  upgrades: Upgrade[];
}

export interface Catalogo {
  fontes: { nome: string; url: string }[];
  avisos: string[];
  armas: Arma[];
  sincronizadoEm: string | null;
}

export interface Material {
  itemId: number | null;
  nome: string;
  foto: string | null;
  enquadramento: Enquadramento | null;
}

/** Quem já comprou um item do catálogo, sem contar ordens canceladas. */
export interface Compradores {
  clientes: {
    id: number;
    nome: string;
    quantidade: number;
    ordens: number;
    ultimaCompra: string;
    /** Os níveis comprados de uma arma, ou as armas em que o attachment foi encaixado. */
    itens: { nome: string; quantidade: number }[];
  }[];
  /** Unidades em ordens sem cliente informado. */
  semCliente: number;
}

/** O item, um attachment ou um upgrade, com o que cada fabricação gasta. */
export interface Parte {
  tipo: 'item' | 'attachment' | 'upgrade';
  nome: string;
  rendimento: number;
  materiais: (Material & { quantidade: number })[];
}

export interface MaterialDaOrdem extends Material {
  total: number;
  abatido: number;
  restante: number;
}

export interface Entrega {
  id: number;
  quantidade: number;
  /** Data e hora em ISO (UTC). */
  data: string;
  /** Nome da conta de onde saiu; null se não saiu de nenhuma, ou se a conta foi excluída. */
  conta: string | null;
}

/** Um item dentro de uma ordem de serviço. */
export interface LinhaOrdem {
  id: number;
  itemId: number;
  nome: string;
  categoria: Categoria;
  subcategoria: string | null;
  arma: string | null;
  nivel: number | null;
  foto: string | null;
  enquadramento: Enquadramento | null;
  attachments: { itemId: number; nome: string; slot: string; valor: number; concluidos: number }[];
  upgrades: { id: string; nome: string; valor: number; concluidos: number }[];
  observacao: string;
  /** Valor do item quando entrou na ordem, sem attachments e upgrades. */
  valorBase: number;
  valorCadastro: number;
  valorUnitario: number;
  valorTotal: number;
  valorConcluido: number;
  valorEntregue: number;
  quantidade: number;
  /** Unidades completas: em uma arma, só as que têm todas as peças prontas. */
  concluidos: number;
  /** Só o item, sem contar as amplificações e os attachments. */
  itemConcluidos: number;
  entregue: number;
  restante: number;
  lancadoEm: string;
  entregas: Entrega[];
  /** O que está em cada conta do jogo agora, já sem o que foi entregue. */
  contas: { id: number; nome: string; plataforma: string; quantidade: number }[];
  /** Só vêm quando a ordem é aberta, não na lista. */
  partes?: Parte[];
  materiais?: MaterialDaOrdem[];
}

/** Lançados que não foram entregues nem estão em uma conta. Negativo quando há mais nas contas do que deveria. */
export const semConta = (l: LinhaOrdem) => l.itemConcluidos - l.entregue - l.contas.reduce((soma, c) => soma + c.quantidade, 0);

/** A arma, cada amplificação e cada attachment dela, nesta ordem, com quantas unidades de cada um já foram lançadas. */
export const pecasDaLinha = (l: LinhaOrdem) => [
  { parte: 'arma' as string | number, nome: l.nome, rotulo: l.nivel === AMPLIFICADA ? 'Arma amplificada' : 'Arma', feitos: l.itemConcluidos },
  ...l.upgrades.map((u) => ({ parte: u.id, nome: u.nome, rotulo: 'Amplificação', feitos: u.concluidos })),
  ...l.attachments.map((a) => ({ parte: a.itemId, nome: a.nome, rotulo: `Attachment · ${ROTULO_SLOT[a.slot]}`, feitos: a.concluidos })),
];

/** A linha é uma arma lançada peça por peça? */
export const temPecas = (l: LinhaOrdem) => l.attachments.length + l.upgrades.length > 0;

export type Status = 'pendente' | 'em_andamento' | 'pausada' | 'concluida' | 'cancelada';
export const STATUS: Status[] = ['pendente', 'em_andamento', 'pausada', 'concluida', 'cancelada'];
export const ROTULO_STATUS: Record<Status, string> = {
  pendente: 'Pendente',
  em_andamento: 'Em andamento',
  pausada: 'Pausada',
  concluida: 'Concluída',
  cancelada: 'Cancelada',
};

/** O status como aparece nas telas: a concluída que já foi toda entregue vira "Entregue". Ninguém escolhe; quem calcula é o servidor. */
export type Situacao = Status | 'entregue';
/** "entregue" fica no fim para não trocar as cores do dashboard. */
export const SITUACOES: Situacao[] = [...STATUS, 'entregue'];
export const ROTULO_SITUACAO: Record<Situacao, string> = { ...ROTULO_STATUS, entregue: 'Entregue' };

export interface Pagamento {
  id: number;
  valor: number;
  /** Data e hora em ISO (UTC). */
  data: string;
}

export interface SituacaoAcesso {
  /** Quem está com a sessão aberta. */
  nome: string | null;
  email: string | null;
  /** Entrou com a senha, mas ainda não ligou o app de autenticação: não vê os dados. */
  faltaApp: boolean;
  /** Ninguém ativou o acesso ainda, e aqui dá para criar o primeiro usuário. */
  primeiro: boolean;
  /** Ninguém ativou o acesso ainda, e só o link de ativação resolve. */
  fechado: boolean;
}

export interface Identidade {
  nome: string;
  email: string;
}
export type Entrada = Identidade & { faltaApp: boolean };
/** O link vai por e-mail; quando não dá, volta para o administrador mandar de outro jeito. */
export interface EnvioConvite {
  enviadoPara?: string;
  convite?: string;
}

export interface DadosAutenticador {
  segredo: string;
  uri: string;
  qr: string;
}

export interface UsuarioAcesso extends Identidade {
  id: number;
  criadoEm: string;
  /** Já criou a senha e ligou o app. */
  ativo: boolean;
  voce: boolean;
}

export interface ContaAcesso extends Identidade {
  administrador: boolean;
  codigosRestantes: number;
  confirmada: boolean;
  /** Vazia para quem não é administrador. */
  usuarios: UsuarioAcesso[];
}

/** Conta do jogo usada para farmar. */
export interface Conta {
  id: number;
  nome: string;
  plataforma: string;
  email: string;
}

export interface Cliente {
  id: number;
  nome: string;
  nicks: string[];
  /** Um dos nicks; vazio, o cliente aparece pelo nome. */
  nickExibido: string;
  /** Com um nick exibido: aparece "Nome - Nick" em vez de só o nick. */
  nickComNome: boolean;
  /** Como aparece no sistema: o nome, o nick exibido ou os dois. Quem calcula é o servidor. */
  exibicao: string;
  contato: string;
  origem: string;
  observacoes: string;
  /** De 0,5 a 5, de meia em meia estrela. */
  nota: number | null;
  comentarioNota: string;
}

export type DadosCliente = Omit<Cliente, 'id' | 'exibicao'>;

/** O nome e os nicks que não são o que aparece. */
export function outrosNomes(c: Cliente): string {
  const nicks = c.nicks.filter((n) => n !== c.nickExibido);
  return [c.nickExibido && !c.nickComNome && `Nome: ${c.nome}`, nicks.length && `${nicks.length === 1 ? 'Nick' : 'Nicks'}: ${nicks.join(', ')}`].filter(Boolean).join(' · ');
}

export interface Ordem {
  id: number;
  /** AAAA-MM-DD */
  dataCriacao: string;
  /** AAAA-MM-DD */
  dataPrevista: string;
  status: Status;
  statusManual: boolean;
  situacao: Situacao;
  /** Do mais novo para o mais antigo. */
  pagamentos: Pagamento[];
  valorPago: number;
  observacoes: string;
  /** "nome" é como o cliente aparece no sistema; "nomes", o nome e todos os nicks, para a busca. */
  cliente: { id: number; nome: string; nomes: string[] } | null;
  itens: LinhaOrdem[];
  materiais?: MaterialDaOrdem[];
  /** Do mais novo para o mais antigo. Só vem quando a ordem é aberta. */
  historico?: Acontecimento[];
}

export interface Acontecimento {
  id: number;
  tipo: 'lancamento' | 'edicao' | 'remocao' | 'fabricacao' | 'producao' | 'contas' | 'entrega' | 'pagamento' | 'status';
  texto: string;
  /** Data e hora em ISO (UTC), ou só AAAA-MM-DD nos lançamentos anteriores ao histórico. */
  em: string;
}

export interface NovaLinha {
  itemId: number;
  quantidade: number;
  attachments: number[];
  upgrades: string[];
  observacao: string;
  /** Sem ele, o servidor usa o valor do cadastro no momento. */
  valorBase?: number;
}

export type MedidaPainel =
  | 'lancadosValor' | 'lancadosQuantidade' | 'fabricadosValor' | 'fabricadosQuantidade' | 'entreguesValor' | 'entreguesQuantidade'
  | 'ordensQuantidade' | 'ordensValor' | 'ordensValorValidas' | 'ordensAtingido' | 'ordensRestante' | 'ordensConcluidos' | 'ordensPendentes';
type GruposPainel = { id: string; nome: string; total: number }[];

export interface Painel {
  inicio: string;
  fim: string;
  medidas: Record<
    MedidaPainel,
    { total: number; tempo: { dia: string; total: number }[]; status: GruposPainel; cliente: GruposPainel; item: GruposPainel }
  >;
  /** Fabricado antes de o sistema guardar o dia; não entra em nenhum período. */
  fabricadosSemDia: { quantidade: number; valor: number };
}

/** Um dado do dashboard e como o usuário escolheu ver. As opções estão em painel/arranjo.ts. */
export interface Bloco {
  dado: string;
  tipo: string;
  /** Separado por data, status, cliente ou item; vazio quando não se separa. */
  por: string;
  ordem: string;
}

export interface LinhaPainel {
  colunas: number;
  blocos: Bloco[];
}

export interface ResumoOrdem {
  total: number;
  concluidos: number;
  entregue: number;
  percentual: number;
  valorTotal: number;
  valorConcluido: number;
  percentualValor: number;
  valorEntregue: number;
  valorPago: number;
  atrasada: boolean;
}

/** Arredonda para baixo, para 100% só aparecer quando acabou mesmo. */
export const porcento = (parte: number, todo: number) => (todo ? Math.floor((parte / todo) * 100) : 0);

export function resumir(ordem: Ordem): ResumoOrdem {
  const somar = (fn: (l: LinhaOrdem) => number) => exato(ordem.itens.reduce((s, l) => s + fn(l), 0));
  const total = somar((l) => l.quantidade);
  const concluidos = somar((l) => l.concluidos);
  const valorTotal = somar((l) => l.valorTotal);
  const valorConcluido = somar((l) => l.valorConcluido);
  return {
    total,
    concluidos,
    entregue: somar((l) => l.entregue),
    percentual: porcento(concluidos, total),
    valorTotal,
    valorConcluido,
    percentualValor: porcento(valorConcluido, valorTotal),
    valorEntregue: somar((l) => l.valorEntregue),
    valorPago: ordem.valorPago,
    atrasada: !['concluida', 'cancelada'].includes(ordem.status) && ordem.dataPrevista < diaLocal(),
  };
}

/** Compras de um cliente. Ordens canceladas ficam de fora. É o valor das ordens, não o que já foi pago. */
export function somarCompras(ordens: Ordem[]) {
  const validas = ordens.filter((o) => o.status !== 'cancelada');
  const somar = (os: Ordem[]) => os.reduce((soma, o) => soma + resumir(o).valorTotal, 0);
  return {
    ordens: validas.length,
    canceladas: ordens.length - validas.length,
    valor: somar(validas),
    valorConcluidas: somar(validas.filter((o) => o.status === 'concluida')),
  };
}

export const ROTULO_SLOT: Record<string, string> = {
  Muzzle: 'Boca',
  'Shotgun-Muzzle': 'Boca de escopeta',
  Underbarrel: 'Acoplamento inferior',
  'Light-Mag': 'Carregador leve',
  'Medium-Mag': 'Carregador médio',
  'Shotgun-Mag': 'Carregador de escopeta',
  Stock: 'Coronha',
};

export const ROTULO_RARIDADE: Record<string, string> = {
  Common: 'Comum',
  Uncommon: 'Incomum',
  Rare: 'Raro',
  Epic: 'Épico',
  Legendary: 'Lendário',
  Amplified: 'Amplificado',
};

/** Prazo de entrega em palavras: "hoje", "em 3 dias", "atrasada há 2 dias". */
export function prazo(ordem: Ordem): string {
  const dias = Math.round((Date.parse(ordem.dataPrevista) - Date.parse(diaLocal())) / 86_400_000);
  if (['concluida', 'cancelada'].includes(ordem.status)) return '';
  if (dias < 0) return `atrasada há ${-dias} ${dias === -1 ? 'dia' : 'dias'}`;
  return dias === 0 ? 'hoje' : dias === 1 ? 'amanhã' : `em ${dias} dias`;
}

export const rotuloNivel = (nivel: number) => (nivel === AMPLIFICADA ? 'Amplificada' : `Nível ${nivel}`);

/** Nível de um item, sabendo quais outros a mesma arma tem. */
export const rotuloVersao = (item: Item, versoes: Item[]) =>
  item.nivel !== AMPLIFICADA && !versoes.some((v) => v !== item && v.nivel !== AMPLIFICADA) ? 'Nível único' : rotuloNivel(item.nivel!);

/** Sem acentos e em minúsculas, para as buscas. */
export const normalizar = (texto: string) =>
  texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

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
