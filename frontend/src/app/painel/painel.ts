import { DecimalPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Icone } from '../comum/icone';
import { Menu } from '../comum/menu';
import { ReaisPipe } from '../comum/reais';
import { Opcao, Seletor } from '../comum/seletor';
import { Bloco, Painel } from '../modelos';
import { BlocoTela, LinhaTela, MAX_COLUNAS, novoId, paraGravar, paraTela, tituloDe } from './arranjo';
import { BlocoPainel } from './bloco';
import { FormBloco } from './form-bloco';
import { Agrupamento, PERIODOS, diasEntre } from './periodos';

type Periodo = keyof typeof PERIODOS | 'personalizado';

@Component({
  selector: 'app-painel',
  imports: [Seletor, Icone, Menu, BlocoPainel, FormBloco, ReaisPipe, DecimalPipe],
  templateUrl: './painel.html',
})
export class PainelPagina {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);

  protected readonly periodos: { valor: Periodo; rotulo: string }[] = [
    { valor: 'hoje', rotulo: 'Hoje' },
    { valor: 'semana', rotulo: 'Esta semana' },
    { valor: 'mes', rotulo: 'Este mês' },
    { valor: 'personalizado', rotulo: 'Período personalizado' },
  ];
  protected readonly periodo = signal<Periodo>('mes');
  protected readonly inicio = signal(PERIODOS.mes()[0]);
  protected readonly fim = signal(PERIODOS.mes()[1]);
  protected readonly agrupamento = signal<Agrupamento>('dia');
  protected readonly carregando = signal(false);
  /** Traz junto o período dela, que só muda na tela quando a resposta chega. */
  protected readonly dados = signal<Painel | null>(null);

  protected readonly agrupamentos: Opcao<Agrupamento>[] = [
    { valor: 'dia', rotulo: 'Por dia' },
    { valor: 'semana', rotulo: 'Por semana' },
    { valor: 'mes', rotulo: 'Por mês' },
  ];
  protected readonly opcoesColunas: Opcao<number>[] = Array.from({ length: MAX_COLUNAS }, (_, i) => ({
    valor: i + 1, rotulo: i ? `${i + 1} colunas` : '1 coluna',
  }));

  /** null até o arranjo gravado chegar. */
  protected readonly linhas = signal<LinhaTela[] | null>(null);
  protected readonly editando = signal(false);
  protected readonly formulario = signal<{ linha: number; bloco: BlocoTela | null } | null>(null);
  protected readonly arrastado = signal<number | null>(null);
  protected readonly alvo = signal<number | null>(null);
  private readonly blocos = computed(() => (this.linhas() ?? []).flatMap((l) => l.blocos));
  protected readonly temBlocos = computed(() => this.blocos().length > 0);
  protected readonly mostraFabricados = computed(() => this.blocos().some((b) => b.dado.startsWith('fabricados')));
  protected readonly tituloDe = tituloDe;

  private pedido = 0;
  /** Uma gravação de cada vez, para a última escolha ser a que fica. */
  private gravacao: Promise<unknown> = Promise.resolve();

  constructor() {
    this.carregar();
    this.avisos.tentar(this.api.arranjoPainel()).then((r) => this.linhas.set(paraTela(r ? r.valor : null)));
  }

  protected escolher(periodo: Periodo) {
    this.periodo.set(periodo);
    if (periodo === 'personalizado') return;
    const [inicio, fim] = PERIODOS[periodo]();
    this.trocarDatas(inicio, fim);
  }

  protected trocarDatas(inicio: string, fim: string) {
    this.inicio.set(inicio);
    this.fim.set(fim);
    if (inicio && fim && inicio <= fim) this.carregar();
  }

  private async carregar() {
    const [inicio, fim, pedido] = [this.inicio(), this.fim(), ++this.pedido];
    this.carregando.set(true);
    const resposta = await this.avisos.tentar(this.api.painel(inicio, fim));
    // Uma resposta antiga não pode substituir a do último período escolhido.
    if (pedido !== this.pedido) return;
    this.carregando.set(false);
    if (!resposta) return;
    const dias = diasEntre(inicio, fim);
    this.agrupamento.set(dias <= 62 ? 'dia' : dias <= 366 ? 'semana' : 'mes');
    this.dados.set(resposta.valor);
  }

  // ---- Arranjo ----
  protected soNumeros(linha: LinhaTela) {
    return linha.blocos.every((b) => b.tipo === 'numero');
  }

  protected adicionarLinha() {
    this.mudar((ls) => [...ls, { id: novoId(), colunas: 4, blocos: [] }]);
  }

  protected mudarColunas(id: number, colunas: number) {
    this.mudar((ls) => ls.map((l) => (l.id === id ? { ...l, colunas } : l)));
  }

  protected moverLinha(de: number, para: number) {
    this.mudar((ls) => ls.toSpliced(de, 1).toSpliced(para, 0, ls[de]));
  }

  protected async excluirLinha(linha: LinhaTela) {
    const quantos = linha.blocos.length;
    const sim = !quantos || (await this.avisos.confirmar('Excluir esta linha?', quantos === 1 ? 'O bloco dela sai do dashboard.' : `Os ${quantos} blocos dela saem do dashboard.`));
    if (sim) this.mudar((ls) => ls.filter((l) => l.id !== linha.id));
  }

  protected salvarBloco(bloco: Bloco) {
    const { linha, bloco: antigo } = this.formulario()!;
    this.formulario.set(null);
    this.naLinha(linha, (bs) => (antigo ? bs.map((b) => (b.id === antigo.id ? { ...bloco, id: b.id } : b)) : [...bs, { ...bloco, id: novoId() }]));
  }

  protected duplicar(linha: number, posicao: number) {
    this.naLinha(linha, (bs) => bs.toSpliced(posicao + 1, 0, { ...bs[posicao], id: novoId() }));
  }

  protected excluir(id: number) {
    this.mudar((ls) => ls.map((l) => ({ ...l, blocos: l.blocos.filter((b) => b.id !== id) })));
  }

  /** Um lugar antes ou depois. Na ponta da linha, passa para a vizinha. */
  protected mover(id: number, passo: 1 | -1) {
    const linhas = this.linhas()!;
    const n = linhas.findIndex((l) => l.blocos.some((b) => b.id === id));
    const i = linhas[n].blocos.findIndex((b) => b.id === id) + passo;
    if (i >= 0 && i < linhas[n].blocos.length) return this.colocar(id, linhas[n].id, i);
    const vizinha = linhas[n + passo];
    if (vizinha) this.colocar(id, vizinha.id, passo > 0 ? 0 : vizinha.blocos.length);
  }

  /** Tira o bloco de onde está e põe na posição pedida, contada já sem ele. */
  private colocar(id: number, linha: number, posicao: number) {
    const bloco = this.blocos().find((b) => b.id === id);
    if (!bloco) return;
    this.mudar((ls) =>
      ls.map((l) => {
        const outros = l.blocos.filter((b) => b.id !== id);
        return { ...l, blocos: l.id === linha ? outros.toSpliced(posicao, 0, bloco) : outros };
      }),
    );
  }

  protected async restaurar() {
    if (await this.avisos.confirmar('Voltar ao dashboard padrão?', 'As linhas e os blocos que você montou serão trocados pelos originais.', 'Voltar ao padrão')) {
      this.mudar(() => paraTela(null));
    }
  }

  private naLinha(id: number, fn: (blocos: BlocoTela[]) => BlocoTela[]) {
    this.mudar((ls) => ls.map((l) => (l.id === id ? { ...l, blocos: fn(l.blocos) } : l)));
  }

  private mudar(fn: (linhas: LinhaTela[]) => LinhaTela[]) {
    const novas = fn(this.linhas()!);
    this.linhas.set(novas);
    this.gravacao = this.gravacao.then(() => this.avisos.tentar(this.api.gravarArranjoPainel(paraGravar(novas))));
  }

  // ---- Arrastar ----
  protected pegar(evento: DragEvent, id: number) {
    this.arrastado.set(id);
    evento.dataTransfer!.effectAllowed = 'move';
    evento.dataTransfer!.setData('text/plain', String(id));
    const cartao = (evento.target as HTMLElement).closest('li');
    if (cartao) evento.dataTransfer!.setDragImage(cartao, 20, 20);
  }

  /** Em cima de um bloco, entra no lugar dele; no espaço livre da linha (alvo null), vai para o fim. */
  protected passar(evento: DragEvent, alvo: number | null) {
    if (this.arrastado() === null) return;
    evento.preventDefault();
    evento.stopPropagation();
    this.alvo.set(alvo);
  }

  protected soltar(evento: DragEvent, linha: number, posicao: number) {
    const id = this.arrastado();
    if (id === null) return;
    evento.preventDefault();
    evento.stopPropagation();
    this.colocar(id, linha, posicao);
    this.largar();
  }

  protected largar() {
    this.arrastado.set(null);
    this.alvo.set(null);
  }
}
