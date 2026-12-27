import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, inject, output, signal } from '@angular/core';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Janela } from '../comum/janela';
import { Backup } from '../modelos';
import { Cadastro } from './cadastro';

/** Cópias do catálogo: as feitas sozinhas antes de cada atualização e as pedidas aqui. */
@Component({
  selector: 'app-backups',
  imports: [Janela, DatePipe, DecimalPipe],
  template: `
    <app-janela titulo="Backups do catálogo" (fechou)="fechou.emit()">
      <p class="ajuda">
        Um backup é guardado sozinho antes de cada "Buscar novidades". Voltar a um deles recupera o catálogo daquele momento, sem mexer nas ordens.
        Ficam aqui os 10 mais recentes; para guardar por mais tempo, baixe o arquivo.
      </p>
      @if (backups(); as lista) {
        <ul>
          @for (b of lista; track b.id) {
            <li>
              <div>
                <strong>{{ b.criadoEm | date: "dd/MM/yyyy 'às' HH:mm" }}</strong>
                <p class="tipo">{{ b.motivo }} · {{ b.itens | number }} itens</p>
              </div>
              <a class="botao" [href]="'/api/backups/' + b.id" download>Baixar</a>
              <button type="button" class="botao" [disabled]="ocupado()" (click)="manterPrecos.set(true); voltando.set(b)">Voltar a este</button>
            </li>
          } @empty {
            <li class="vazio">Nenhum backup ainda.</li>
          }
        </ul>
      }
      <div class="rodape-janela">
        <button type="button" class="botao primario" [disabled]="ocupado()" (click)="criar()">{{ ocupado() ? 'Aguarde…' : 'Fazer backup agora' }}</button>
      </div>
    </app-janela>
    @if (voltando(); as b) {
      <app-janela [titulo]="'Voltar a ' + (b.criadoEm | date: 'dd/MM/yyyy, HH:mm') + '?'" (fechou)="voltando.set(null)">
        <label class="marcar">
          <input type="checkbox" [checked]="manterPrecos()" (change)="manterPrecos.set($any($event.target).checked)" />
          Manter meus preços e ocultos atuais
        </label>
        <p class="ajuda dica">
          {{ manterPrecos()
            ? 'Os dados do jogo e as outras edições do cadastro voltam ao que eram.'
            : 'Tudo volta ao que era, inclusive preços e ocultos mudados depois desse backup.' }}
          As ordens continuam iguais, e o catálogo de agora fica guardado em outro backup.
        </p>
        <div class="rodape-janela">
          <button type="button" class="botao" (click)="voltando.set(null)">Cancelar</button>
          <button type="button" class="botao primario" [disabled]="ocupado()" (click)="voltar(b)">{{ ocupado() ? 'Aguarde…' : 'Voltar' }}</button>
        </div>
      </app-janela>
    }
  `,
  styles: `
    ul { margin-top: 1rem; }
    li:not(.vazio) { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; padding: 0.75rem 0; border-top: 1px solid var(--borda); }
    li > div { flex: 1 1 14rem; }
  `,
})
export class Backups implements OnInit {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);
  private readonly cadastro = inject(Cadastro);
  readonly fechou = output<void>();
  protected readonly backups = signal<Backup[] | null>(null);
  protected readonly ocupado = signal(false);
  /** Backup à espera de confirmação. */
  protected readonly voltando = signal<Backup | null>(null);
  protected readonly manterPrecos = signal(true);

  async ngOnInit() {
    const resposta = await this.avisos.tentar(this.api.listarBackups());
    if (resposta) this.backups.set(resposta.valor);
  }

  protected async criar() {
    this.ocupado.set(true);
    const resposta = await this.avisos.tentar(this.api.criarBackup());
    this.ocupado.set(false);
    if (!resposta) return;
    this.backups.set(resposta.valor);
    this.avisos.mostrar('Backup guardado.');
  }

  protected async voltar(backup: Backup) {
    this.ocupado.set(true);
    if (await this.avisos.tentar(this.api.restaurarBackup(backup.id, this.manterPrecos()))) {
      this.voltando.set(null);
      await this.cadastro.carregar();
      this.avisos.mostrar('O catálogo voltou ao que era.');
      await this.ngOnInit();
    }
    this.ocupado.set(false);
  }
}
