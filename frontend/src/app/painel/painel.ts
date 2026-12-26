import { DecimalPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { ReaisPipe, reais } from '../comum/reais';
import { Opcao, Seletor } from '../comum/seletor';
import { Painel, ROTULO_STATUS, STATUS, porcento } from '../modelos';
import { Colunas } from './colunas';
import { Agrupamento, PERIODOS, agrupar, diasEntre } from './periodos';

type Periodo = keyof typeof PERIODOS | 'personalizado';

@Component({
  selector: 'app-painel',
  imports: [RouterLink, Colunas, Seletor, ReaisPipe, DecimalPipe],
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
  /** Período dos dados que estão na tela, que só muda quando a resposta chega. */
  private readonly resposta = signal<{ dados: Painel; inicio: string; fim: string } | null>(null);
  protected readonly dados = computed(() => this.resposta()?.dados);

  protected readonly agrupamentos = computed<Opcao<Agrupamento>[]>(() => [
    { valor: 'dia', rotulo: 'Por dia' },
    { valor: 'semana', rotulo: 'Por semana' },
    { valor: 'mes', rotulo: 'Por mês' },
  ]);
  protected readonly pontos = computed(() => {
    const r = this.resposta();
    return r ? agrupar(r.dados.lancados.serie, r.inicio, r.fim, this.agrupamento()) : [];
  });
  protected readonly status = computed(() => {
    const contagem = this.dados()?.ordens.porStatus;
    const maior = Math.max(1, ...Object.values(contagem ?? {}));
    return STATUS.map((s) => ({ id: s, nome: ROTULO_STATUS[s], total: contagem?.[s] ?? 0, largura: ((contagem?.[s] ?? 0) / maior) * 100 }));
  });
  protected readonly progresso = computed(() => {
    const o = this.dados()?.ordens;
    const total = (o?.itensConcluidos ?? 0) + (o?.itensPendentes ?? 0);
    return {
      total,
      itens: porcento(o?.itensConcluidos ?? 0, total),
      valor: porcento(o?.valorAtingido ?? 0, o?.valorValidas ?? 0),
    };
  });

  protected readonly numero = (n: number) => n.toLocaleString('pt-BR');
  protected readonly itens = (n: number) => `${this.numero(n)} ${n === 1 ? 'item' : 'itens'}`;
  protected readonly reais = reais;
  protected readonly reaisCurto = (centavos: number) =>
    'R$ ' + (centavos / 100).toLocaleString('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

  private pedido = 0;

  constructor() {
    this.carregar();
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
    this.resposta.set({ dados: resposta.valor, inicio, fim });
  }
}
