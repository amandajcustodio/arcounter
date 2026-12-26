import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Janela } from '../comum/janela';
import { ReaisPipe } from '../comum/reais';
import { Opcao, Seletor } from '../comum/seletor';
import { Cadastro } from '../itens/cadastro';
import { FotoItem } from '../itens/foto-item';
import { Partes } from '../itens/partes';
import {
  Entrega, LinhaOrdem, NovaLinha, Ordem, ROTULO_SLOT, ROTULO_STATUS, STATUS, Status, paraCampoDataHora, resumir, rotuloNivel,
} from '../modelos';
import { Acompanhamento } from './acompanhamento';
import { Concluir } from './concluir';
import { FormLinha } from './form-linha';
import { ProgressoOrdem } from './progresso-ordem';

@Component({
  selector: 'app-ordem',
  imports: [
    RouterLink, DatePipe, DecimalPipe, ReaisPipe, FotoItem, Partes, Janela, Seletor, FormLinha, ProgressoOrdem, Concluir, Acompanhamento,
  ],
  templateUrl: './ordem.html',
})
export class OrdemPagina implements OnInit {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);
  private readonly router = inject(Router);
  protected readonly cadastro = inject(Cadastro);

  /** Vem da rota /ordens/:id */
  readonly id = input.required<string>();

  protected readonly rotulosSlot = ROTULO_SLOT;
  protected readonly rotuloNivel = rotuloNivel;
  protected readonly paraCampoDataHora = paraCampoDataHora;
  protected readonly opcoesStatus: Opcao<Status>[] = STATUS.map((s) => ({ valor: s, rotulo: ROTULO_STATUS[s] }));

  protected readonly ordem = signal<Ordem | null>(null);
  protected readonly criacao = signal('');
  protected readonly prevista = signal('');
  protected readonly ocupado = signal(false);
  protected readonly entregaEmEdicao = signal<number | null>(null);
  protected readonly linhaEmEdicao = signal<LinhaOrdem | null>(null);
  protected readonly acompanhando = signal(false);

  protected readonly resumo = computed(() => {
    const ordem = this.ordem();
    return ordem && resumir(ordem);
  });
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
  protected readonly datasMudaram = computed(() => {
    const ordem = this.ordem();
    return !!ordem && (ordem.dataCriacao !== this.criacao() || ordem.dataPrevista !== this.prevista());
  });

  async ngOnInit() {
    this.cadastro.carregar();
    const ordem = await this.avisos.tentar(this.api.buscarOrdem(this.id()));
    if (!ordem) {
      this.router.navigate(['/ordens']);
      return;
    }
    this.ordem.set(ordem.valor);
    this.criacao.set(ordem.valor.dataCriacao);
    this.prevista.set(ordem.valor.dataPrevista);
  }

  protected async salvarDatas(ordem: Ordem) {
    const datas = { dataCriacao: this.criacao(), dataPrevista: this.prevista() };
    await this.aplicar(this.api.editarOrdem(ordem.id, datas), 'Datas atualizadas.');
  }

  protected async mudarStatus(ordem: Ordem, status: Status) {
    await this.aplicar(this.api.mudarStatus(ordem.id, status), `Status: ${ROTULO_STATUS[status]}.`);
  }

  protected async excluirOrdem(ordem: Ordem) {
    const sim = await this.avisos.confirmar(
      `Excluir a ordem ${ordem.id}?`,
      'Os itens dela e todo o histórico de entregas também serão apagados.',
    );
    if (sim && (await this.avisos.tentar(this.api.excluirOrdem(ordem.id)))) {
      this.avisos.mostrar('Ordem excluída.');
      this.router.navigate(['/ordens']);
    }
  }

  protected async adicionarLinha(ordem: Ordem, linha: NovaLinha) {
    await this.aplicar(this.api.adicionarLinha(ordem.id, linha), 'Item adicionado.');
  }

  protected async salvarLinha(linha: LinhaOrdem, dados: NovaLinha) {
    const { itemId, ...alteracoes } = dados;
    if (await this.aplicar(this.api.editarLinha(linha.id, alteracoes), 'Item da ordem atualizado.')) {
      this.linhaEmEdicao.set(null);
    }
  }

  protected async usarValorAtual(linha: LinhaOrdem) {
    if (await this.aplicar(this.api.editarLinha(linha.id, { atualizarValores: true }), 'Valores atualizados pelo cadastro.')) {
      this.linhaEmEdicao.set(null);
    }
  }

  protected async concluir(linha: LinhaOrdem, concluidos: number) {
    await this.aplicar(this.api.concluir(linha.id, concluidos), `${linha.nome}: ${concluidos} de ${linha.quantidade} concluído(s).`);
  }

  protected async mudarMeta(linha: LinhaOrdem, campo: HTMLInputElement) {
    const quantidade = campo.valueAsNumber;
    if (quantidade === linha.quantidade) return;
    const ok = await this.aplicar(this.api.editarLinha(linha.id, { quantidade }), 'Quantidade atualizada.');
    if (!ok) campo.value = String(linha.quantidade);
  }

  protected async removerLinha(linha: LinhaOrdem) {
    const detalhe = linha.entregas.length
      ? 'O histórico de entregas deste item nesta ordem também será apagado.'
      : 'O item continua no cadastro.';
    if (await this.avisos.confirmar(`Remover ${linha.nome} da ordem?`, detalhe, 'Remover')) {
      await this.aplicar(this.api.excluirLinha(linha.id), 'Item removido da ordem.');
    }
  }

  protected async entregar(linha: LinhaOrdem, quantidade: number, campo: HTMLInputElement) {
    if (this.ocupado()) return;
    const ok = await this.aplicar(
      this.api.entregar(linha.id, quantidade),
      `Entrega registrada: ${quantidade} de ${linha.nome}.`,
    );
    if (ok) campo.value = '1';
  }

  protected async salvarEntrega(entrega: Entrega, quantidade: number, data: string) {
    // Só troca o horário se ele foi mexido, para não perder os segundos originais.
    const novaData = data === paraCampoDataHora(entrega.data) ? entrega.data : data && new Date(data).toISOString();
    if (await this.aplicar(this.api.editarEntrega(entrega.id, quantidade, novaData), 'Entrega atualizada.')) {
      this.entregaEmEdicao.set(null);
    }
  }

  protected async excluirEntrega(linha: LinhaOrdem, entrega: Entrega) {
    const sim = await this.avisos.confirmar(
      'Excluir esta entrega?',
      `${entrega.quantidade} de ${linha.nome} volta(m) para o que falta entregar.`,
    );
    if (sim) await this.aplicar(this.api.excluirEntrega(entrega.id), 'Entrega excluída.');
  }

  /** Executa a alteração e mostra na tela a ordem recalculada pelo servidor. */
  private async aplicar(chamada: Promise<Ordem>, sucesso: string): Promise<boolean> {
    this.ocupado.set(true);
    const resposta = await this.avisos.tentar(chamada);
    this.ocupado.set(false);
    if (!resposta) return false;
    this.ordem.set(resposta.valor);
    this.avisos.mostrar(sucesso);
    return true;
  }
}
