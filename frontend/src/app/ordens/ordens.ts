import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Ordem, ROTULO_SITUACAO, resumir } from '../modelos';

@Component({
  selector: 'app-ordens',
  imports: [RouterLink, DatePipe, DecimalPipe],
  template: `
    <div class="cabecalho">
      <h1>Ordens de serviço</h1>
      <a routerLink="/ordens/nova" class="botao primario">Nova ordem de serviço</a>
    </div>

    @if (ordens()) {
      <ul class="lista-ordens">
        @for (o of cartoes(); track o.ordem.id) {
          <li class="cartao ordem">
            <div>
              <h2><a [routerLink]="['/ordens', o.ordem.id]">Ordem {{ o.ordem.id }}</a></h2>
              <span class="situacao" [class]="o.situacao">{{ rotulos[o.situacao] }}</span>
            </div>
            <dl>
              <div><dt>Criada em</dt><dd>{{ o.ordem.dataCriacao | date: 'dd/MM/yyyy' }}</dd></div>
              <div><dt>Entrega prevista</dt><dd>{{ o.ordem.dataPrevista | date: 'dd/MM/yyyy' }}</dd></div>
              <div><dt>Entregue</dt><dd>{{ o.entregue | number }} de {{ o.meta | number }}</dd></div>
            </dl>
            <progress [value]="o.entregue" [max]="o.meta || 1" [class]="o.situacao" aria-label="Progresso"></progress>
            <p class="apagado resumo-itens">
              @for (l of o.ordem.itens; track l.id) {
                <span>{{ l.nome }}: {{ l.restante ? 'faltam ' + l.restante : 'completo' }}</span>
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
          <li class="vazio">Nenhuma ordem ainda. Crie uma com os itens e as quantidades da semana.</li>
        }
      </ul>
    }
  `,
})
export class OrdensPagina {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);

  protected readonly rotulos = ROTULO_SITUACAO;
  protected readonly ordens = signal<Ordem[] | null>(null);
  protected readonly cartoes = computed(() =>
    (this.ordens() ?? []).map((ordem) => ({ ordem, ...resumir(ordem) })),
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
