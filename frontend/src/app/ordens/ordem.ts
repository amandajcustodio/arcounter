import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { CampoCliente } from '../clientes/campo-cliente';
import { Guardar } from '../contas/guardar';
import { Icone } from '../comum/icone';
import { Janela } from '../comum/janela';
import { Menu } from '../comum/menu';
import { ReaisPipe, exato, reais } from '../comum/reais';
import { Opcao, Seletor } from '../comum/seletor';
import { Cadastro } from '../itens/cadastro';
import { FotoItem } from '../itens/foto-item';
import { Partes } from '../itens/partes';
import { Entrada } from '../itens/vitrine';
import {
  Entrega, Item, LinhaOrdem, NovaLinha, Ordem, ROTULO_SITUACAO, ROTULO_SLOT, ROTULO_STATUS, STATUS, Status, pecasDaLinha, prazo, resumir, semConta, temPecas,
} from '../modelos';
import { Entregas } from './entregas';
import { EscolherItem } from './escolher-item';
import { FolhaOrdem } from './folha-ordem';
import { FormLinha } from './form-linha';
import { HistoricoOrdem } from './historico-ordem';
import { Lancados } from './lancados';
import { Lancar } from './lancar';
import { MateriaisOrdem } from './materiais-ordem';
import { Pagamentos } from './pagamentos';
import { Pecas } from './pecas';
import { ProgressoOrdem } from './progresso-ordem';

@Component({
  selector: 'app-ordem',
  imports: [
    RouterLink, DatePipe, DecimalPipe, ReaisPipe, FotoItem, Partes, Janela, Seletor, FormLinha, ProgressoOrdem, Lancados, Lancar, Pecas, FolhaOrdem,
    Icone, Menu, CampoCliente, Guardar, Entregas, Pagamentos, EscolherItem, MateriaisOrdem, HistoricoOrdem,
  ],
  templateUrl: './ordem.html',
})
export class OrdemPagina implements OnInit {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);
  private readonly router = inject(Router);
  private readonly titulo = inject(Title);
  protected readonly cadastro = inject(Cadastro);

  /** Vem da rota /ordens/:id */
  readonly id = input.required<string>();

  protected readonly rotulosSlot = ROTULO_SLOT;
  protected readonly prazo = prazo;
  protected readonly semConta = semConta;
  protected readonly temPecas = temPecas;
  protected readonly opcoesStatus = computed<Opcao<Status>[]>(() => {
    const entregue = this.ordem()?.situacao === 'entregue';
    return STATUS.map((s) => ({ valor: s, rotulo: entregue && s === 'concluida' ? ROTULO_SITUACAO.entregue : ROTULO_STATUS[s] }));
  });

  protected readonly ordem = signal<Ordem | null>(null);
  protected readonly criacao = signal('');
  protected readonly prevista = signal('');
  protected readonly ocupado = signal(false);
  protected readonly aba = signal<'itens' | 'materiais'>('itens');
  protected readonly mudandoDatas = signal(false);
  protected readonly escolhendo = signal(false);
  protected readonly configurando = signal<Entrada | null>(null);
  protected readonly entregando = signal<number | null>(null);
  protected readonly pagando = signal(false);
  protected readonly lancando = signal<{ linhaId: number; parte?: string | number } | null>(null);
  protected readonly guardando = signal<number | null>(null);
  protected readonly linhaEmEdicao = signal<LinhaOrdem | null>(null);
  protected readonly imprimindo = signal(false);
  /** Texto em edição; null com a janela fechada. */
  protected readonly observacoes = signal<string | null>(null);
  protected readonly mudandoCliente = signal(false);
  protected readonly comMateriais = signal(true);
  protected readonly comTotal = signal(false);

  protected readonly resumo = computed(() => {
    const ordem = this.ordem();
    return ordem && resumir(ordem);
  });
  protected readonly faltaPagar = computed(() => exato((this.resumo()?.valorTotal ?? 0) - (this.resumo()?.valorPago ?? 0)));
  /** Tudo pronto, mas o status foi definido à mão e não mudou sozinho. */
  protected readonly podeConcluir = computed(() => {
    const [ordem, resumo] = [this.ordem(), this.resumo()];
    return !!ordem && !!resumo?.total && resumo.concluidos === resumo.total && ordem.status !== 'concluida';
  });
  protected readonly edicao = computed(() => {
    const l = this.linhaEmEdicao();
    return (
      l && {
        itemId: l.itemId,
        quantidade: l.quantidade,
        observacao: l.observacao,
        valorBase: l.valorBase,
        attachments: l.attachments.map((a) => a.itemId),
        upgrades: l.upgrades.map((u) => u.id),
        gravada: l,
      }
    );
  });
  protected readonly linhaEntregando = computed(() => this.ordem()?.itens.find((l) => l.id === this.entregando()));
  protected readonly linhaLancando = computed(() => this.ordem()?.itens.find((l) => l.id === this.lancando()?.linhaId));
  protected readonly linhaGuardando = computed(() => this.ordem()?.itens.find((l) => l.id === this.guardando()));
  protected readonly naOrdem = computed(() => {
    const mapa = new Map<number, number>();
    for (const l of this.ordem()?.itens ?? []) mapa.set(l.itemId, (mapa.get(l.itemId) ?? 0) + l.quantidade);
    return mapa;
  });

  async ngOnInit() {
    this.cadastro.carregar();
    const ordem = await this.avisos.tentar(this.api.buscarOrdem(this.id()));
    if (!ordem) {
      this.router.navigate(['/ordens']);
      return;
    }
    this.ordem.set(ordem.valor);
    // Também vira o nome sugerido para o arquivo PDF.
    this.titulo.setTitle(`Ordem ${ordem.valor.id} · ARCounter`);
  }

  protected imprimir() {
    window.print();
    this.imprimindo.set(false);
  }

  protected abrirDatas(ordem: Ordem) {
    this.criacao.set(ordem.dataCriacao);
    this.prevista.set(ordem.dataPrevista);
    this.mudandoDatas.set(true);
  }

  protected itemDaLinha(itens: Item[], linha: LinhaOrdem) {
    return itens.find((i) => i.id === linha.itemId);
  }

  protected async salvarDatas(ordem: Ordem) {
    const datas = { dataCriacao: this.criacao(), dataPrevista: this.prevista() };
    if (await this.aplicar(this.api.editarOrdem(ordem.id, datas), 'Datas atualizadas.')) this.mudandoDatas.set(false);
  }

  protected async salvarObservacoes(ordem: Ordem) {
    if (await this.aplicar(this.api.mudarObservacoes(ordem.id, this.observacoes() ?? ''), 'Observações salvas.')) this.observacoes.set(null);
  }

  protected async mudarCliente(ordem: Ordem, clienteId: number | null) {
    if (await this.aplicar(this.api.mudarCliente(ordem.id, clienteId), clienteId ? 'Cliente da ordem atualizado.' : 'A ordem ficou sem cliente.')) {
      this.mudandoCliente.set(false);
    }
  }

  protected async mudarStatus(ordem: Ordem, status: Status) {
    await this.aplicar(this.api.mudarStatus(ordem.id, status), `Status: ${ROTULO_STATUS[status]}.`);
  }

  protected async excluirOrdem(ordem: Ordem) {
    const sim = await this.avisos.confirmar(
      `Excluir a ordem ${ordem.id}?`,
      'Os itens dela e todo o histórico também serão apagados.',
    );
    if (sim && (await this.avisos.tentar(this.api.excluirOrdem(ordem.id)))) {
      this.avisos.mostrar('Ordem excluída.');
      this.router.navigate(['/ordens']);
    }
  }

  protected async adicionarLinha(ordem: Ordem, linha: NovaLinha) {
    if (await this.aplicar(this.api.adicionarLinha(ordem.id, linha), 'Item adicionado.')) this.configurando.set(null);
  }

  protected async salvarLinha(linha: LinhaOrdem, dados: NovaLinha) {
    const { itemId, ...alteracoes } = dados;
    if (await this.aplicar(this.api.editarLinha(linha.id, alteracoes), 'Item da ordem atualizado.')) {
      this.linhaEmEdicao.set(null);
    }
  }

  protected async usarValorAtual(linha: LinhaOrdem) {
    if (await this.aplicar(this.api.editarLinha(linha.id, { atualizarValores: true }), 'Preços atualizados pelo catálogo.')) {
      this.linhaEmEdicao.set(null);
    }
  }

  /** Em uma arma com várias peças, o botão da linha lança tudo junto; se sobraram só peças soltas, cada uma tem o seu. */
  protected podeLancar(l: LinhaOrdem) {
    if (!temPecas(l)) return l.entregue < l.quantidade;
    return Math.max(...pecasDaLinha(l).map((p) => p.feitos)) < l.quantidade;
  }

  protected async guardar(linha: LinhaOrdem, contas: { contaId: number; quantidade: number }[]) {
    if (await this.aplicar(this.api.guardarLinha(linha.id, contas), 'Contas do item atualizadas.')) this.guardando.set(null);
  }

  protected async removerLinha(linha: LinhaOrdem) {
    const detalhe = linha.entregas.length
      ? 'O histórico de entregas deste item nesta ordem também será apagado.'
      : 'O item continua no catálogo.';
    if (await this.avisos.confirmar(`Remover ${linha.nome} da ordem?`, detalhe, 'Remover')) {
      await this.aplicar(this.api.excluirLinha(linha.id), 'Item removido da ordem.');
    }
  }

  protected async entregar(linha: LinhaOrdem, { valorPago, ...dados }: { quantidade: number; contaId: number | null; valorPago: number }) {
    if (this.ocupado()) return;
    const pagamento = valorPago ? ` Pagamento: ${reais(valorPago)}.` : '';
    await this.aplicar(this.api.entregar(linha.id, { ...dados, pago: valorPago > 0 }), `Entrega registrada: ${dados.quantidade}x ${linha.nome}.${pagamento}`);
  }

  protected async editarEntrega({ entrega, quantidade, data }: { entrega: Entrega; quantidade: number; data: string }) {
    await this.aplicar(this.api.editarEntrega(entrega.id, quantidade, data), 'Entrega corrigida.');
  }

  protected async excluirEntrega(linha: LinhaOrdem, entrega: Entrega) {
    const sim = await this.avisos.confirmar(
      'Excluir esta entrega?',
      `O que ainda falta entregar de ${linha.nome} aumenta em ${entrega.quantidade}.${this.ordem()?.valorPago ? ' Os pagamentos registrados continuam.' : ''}`,
    );
    if (sim) await this.aplicar(this.api.excluirEntrega(entrega.id), 'Entrega excluída.');
  }

  /** Executa a alteração e mostra na tela a ordem recalculada pelo servidor. */
  private async aplicar(chamada: Promise<Ordem>, sucesso = ''): Promise<boolean> {
    this.ocupado.set(true);
    const resposta = await this.avisos.tentar(chamada);
    this.ocupado.set(false);
    if (!resposta) return false;
    this.ordem.set(resposta.valor);
    if (sucesso) this.avisos.mostrar(sucesso);
    return true;
  }
}
