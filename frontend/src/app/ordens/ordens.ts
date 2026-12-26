import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { ReaisPipe } from '../comum/reais';
import { Opcao, Seletor } from '../comum/seletor';
import { Ordem, ROTULO_STATUS, STATUS, resumir } from '../modelos';

@Component({
  selector: 'app-ordens',
  imports: [RouterLink, DatePipe, DecimalPipe, ReaisPipe, Seletor],
  template: `
    <div class="cabecalho">
      <h1>Ordens de serviço</h1>
      <a routerLink="/ordens/nova" class="botao primario">Nova ordem de serviço</a>
    </div>

    @if (ordens(); as todas) {
      @if (todas.length) {
        <div class="filtros">
          <app-seletor rotulo="Status" [opcoes]="opcoes()" [valor]="status()" (mudou)="status.set($event)" />
        </div>
      }
      <ul class="lista-ordens">
        @for (o of cartoes(); track o.ordem.id) {
          <li class="cartao ordem">
            <div>
              <h2><a [routerLink]="['/ordens', o.ordem.id]">Ordem {{ o.ordem.id }}</a></h2>
              <span class="situacao" [class]="o.ordem.status">{{ rotulos[o.ordem.status] }}</span>
              @if (o.atrasada) { <span class="situacao atrasada">Atrasada</span> }
            </div>
            <dl>
              <div><dt>Valor total</dt><dd class="dinheiro">{{ o.valorTotal | reais }}</dd></div>
              <div><dt>Valor atingido</dt><dd>{{ o.valorConcluido | reais }}</dd></div>
              <div><dt>Concluídos</dt><dd>{{ o.concluidos | number }} de {{ o.total | number }} ({{ o.percentual }}%)</dd></div>
              <div><dt>Criada em</dt><dd>{{ o.ordem.dataCriacao | date: 'dd/MM/yyyy' }}</dd></div>
              <div><dt>Entrega prevista</dt><dd>{{ o.ordem.dataPrevista | date: 'dd/MM/yyyy' }}</dd></div>
            </dl>
            <progress [value]="o.concluidos" [max]="o.total || 1" [class.concluida]="o.percentual === 100" aria-label="Progresso de fabricação"></progress>
            <p class="apagado resumo-itens">
              @for (l of o.ordem.itens; track l.id) {
                <span>{{ l.nome }}: {{ l.concluidos < l.quantidade ? 'faltam ' + (l.quantidade - l.concluidos) : 'concluído' }}</span>
              } @empty {
                <span>Sem itens</span>
              }
            </p>
            <div class="acoes">
              <a [routerLink]="['/ordens', o.ordem.id]" class="botao">Abrir</a>
              <button type="button" class="botao texto-perigo" (click)="excluir(o.ordem)"
                [attr.aria-label]="'Excluir ordem ' + o.ordem.id">Excluir</button>
            </div>
          </li>
        } @empty {
          <li class="vazio">{{ todas.length ? 'Nenhuma ordem com esse status.' : 'Nenhuma ordem ainda. Crie uma com os itens e as quantidades da semana.' }}</li>
        }
      </ul>
    }
  `,
})
export class OrdensPagina {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);

  protected readonly rotulos = ROTULO_STATUS;
  protected readonly status = signal('');
  protected readonly ordens = signal<Ordem[] | null>(null);
  protected readonly opcoes = computed<Opcao<string>[]>(() => [
    { valor: '', rotulo: `Todos os status (${this.ordens()?.length ?? 0})` },
    ...STATUS.map((s) => ({
      valor: s,
      rotulo: `${ROTULO_STATUS[s]} (${(this.ordens() ?? []).filter((o) => o.status === s).length})`,
    })),
  ]);
  protected readonly cartoes = computed(() =>
    (this.ordens() ?? [])
      .filter((o) => !this.status() || o.status === this.status())
      .map((ordem) => ({ ordem, ...resumir(ordem) })),
  );

  constructor() {
    this.carregar();
  }

  protected async excluir(ordem: Ordem) {
    const sim = await this.avisos.confirmar(
      `Excluir a ordem ${ordem.id}?`,
      'Os itens dela e todo o histórico de entregas também serão apagados.',
    );
    if (sim && (await this.avisos.tentar(this.api.excluirOrdem(ordem.id)))) {
      this.avisos.mostrar('Ordem excluída.');
      await this.carregar();
    }
  }

  private async carregar() {
    const resposta = await this.avisos.tentar(this.api.listarOrdens());
    if (resposta) this.ordens.set(resposta.valor);
  }
}
