import { Component, ElementRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Estrelas } from '../comum/estrelas';
import { Icone } from '../comum/icone';
import { Janela } from '../comum/janela';
import { Opcao, Seletor } from '../comum/seletor';
import { Cliente } from '../modelos';

const MAX_NICKS = 20;
/** No lugar da posição de um nick. */
const PELO_NOME = -1;

/** Cadastrar ou editar um cliente. */
@Component({
  selector: 'app-form-cliente',
  imports: [Janela, Estrelas, Icone, Seletor],
  template: `
    <app-janela [titulo]="cliente() ? 'Editar cliente' : 'Novo cliente'" (fechou)="fechou.emit()">
      <form class="formulario" (submit)="$event.preventDefault(); salvar()">
        <div>
          <label for="cliente-nome">Nome</label>
          <input id="cliente-nome" required maxlength="100" autocomplete="off" [value]="nome()" (input)="nome.set($any($event.target).value)" />
        </div>
        <fieldset>
          <legend>Nicks (opcional)</legend>
          @for (n of nicks(); track $index) {
            <div class="nick">
              <input maxlength="100" autocomplete="off" [attr.aria-label]="'Nick ' + ($index + 1)" [value]="n" (input)="mudarNick($index, $any($event.target).value)" />
              <button type="button" class="botao so-icone apagar" title="Remover nick" [attr.aria-label]="'Remover nick ' + (n || $index + 1)" (click)="removerNick($index)"><app-icone nome="excluir" /></button>
            </div>
          }
          @if (nicks().length < limite) {
            <button type="button" class="botao" (click)="adicionarNick()"><app-icone nome="adicionar" />Adicionar nick</button>
          }
        </fieldset>
        @if (opcoes().length > 1) {
          <div>
            <label for="cliente-exibicao">Como aparece no sistema</label>
            <app-seletor idCampo="cliente-exibicao" [opcoes]="opcoes()" [valor]="escolha()" (mudou)="escolher($event)" />
          </div>
        }
        <div>
          <label for="cliente-contato">Contato (opcional)</label>
          <input id="cliente-contato" maxlength="200" autocomplete="off" placeholder="Telefone, e-mail, usuário…" [value]="contato()" (input)="contato.set($any($event.target).value)" />
        </div>
        <div>
          <label for="cliente-origem">Origem (opcional)</label>
          <input id="cliente-origem" maxlength="200" autocomplete="off" placeholder="De onde ele veio" [value]="origem()" (input)="origem.set($any($event.target).value)" />
        </div>
        <div>
          <label for="cliente-obs">Observações (opcional)</label>
          <textarea id="cliente-obs" rows="3" maxlength="2000" [value]="observacoes()" (input)="observacoes.set($any($event.target).value)"></textarea>
        </div>
        <div>
          <p class="rotulo">Avaliação (opcional)</p>
          <app-estrelas [valor]="nota()" [editavel]="true" (mudou)="nota.set($event)" />
        </div>
        <div>
          <label for="cliente-comentario">Comentário da avaliação (opcional)</label>
          <textarea id="cliente-comentario" rows="2" maxlength="2000" placeholder="Por que essa nota?" [value]="comentarioNota()" (input)="comentarioNota.set($any($event.target).value)"></textarea>
        </div>
        <div class="rodape-janela">
          <button type="submit" class="botao primario" [disabled]="salvando() || !nome().trim()">{{ salvando() ? 'Salvando…' : 'Salvar cliente' }}</button>
        </div>
      </form>
    </app-janela>
  `,
  styles: `
    .nick { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.5rem; margin-bottom: 0.5rem; }
  `,
})
export class FormCliente implements OnInit {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Sem cliente, cadastra um novo. */
  readonly cliente = input<Cliente | null>(null);
  readonly salvou = output<Cliente>();
  readonly fechou = output<void>();

  protected readonly nome = signal('');
  protected readonly limite = MAX_NICKS;
  protected readonly nicks = signal<string[]>([]);
  /** Guarda a posição, e não o texto, para continuar valendo enquanto o nick é corrigido. */
  private readonly exibido = signal(PELO_NOME);
  private readonly comNome = signal(false);
  /** Cada nick tem duas opções seguidas: só ele (par) e ele com o nome (ímpar). */
  protected readonly escolha = computed(() => (this.exibido() === PELO_NOME ? PELO_NOME : this.exibido() * 2 + (this.comNome() ? 1 : 0)));
  protected readonly opcoes = computed<Opcao<number>[]>(() => [
    { valor: PELO_NOME, rotulo: this.nome().trim() || 'Nome', detalhe: 'Nome' },
    ...this.nicks().flatMap((n, i) => 
      n.trim()
        ? [
            { valor: i * 2, rotulo: n.trim(), detalhe: 'Nick' },
            { valor: i * 2 + 1, rotulo: `${this.nome().trim() || 'Nome'} - ${n.trim()}`, detalhe: 'Nome e nick' },
          ]
        : [],
    ),
  ]);
  protected readonly contato = signal('');
  protected readonly origem = signal('');
  protected readonly observacoes = signal('');
  protected readonly nota = signal<number | null>(null);
  protected readonly comentarioNota = signal('');
  protected readonly salvando = signal(false);

  ngOnInit() {
    const cliente = this.cliente();
    if (!cliente) return;
    this.nome.set(cliente.nome);
    this.nicks.set(cliente.nicks);
    this.exibido.set(cliente.nicks.indexOf(cliente.nickExibido));
    this.comNome.set(cliente.nickComNome);
    this.contato.set(cliente.contato);
    this.origem.set(cliente.origem);
    this.observacoes.set(cliente.observacoes);
    this.nota.set(cliente.nota);
    this.comentarioNota.set(cliente.comentarioNota);
  }

  protected escolher(escolha: number) {
    this.exibido.set(escolha === PELO_NOME ? PELO_NOME : Math.floor(escolha / 2));
    this.comNome.set(escolha !== PELO_NOME && escolha % 2 === 1);
  }

  protected mudarNick(posicao: number, nick: string) {
    this.nicks.update((ns) => ns.map((n, i) => (i === posicao ? nick : n)));
    // Apagado o texto do nick que aparecia, volta para o nome.
    if (!nick.trim() && this.exibido() === posicao) this.exibido.set(PELO_NOME);
  }

  protected adicionarNick() {
    this.nicks.update((ns) => [...ns, '']);
    // O campo só existe depois que a tela é atualizada.
    setTimeout(() => this.elemento.nativeElement.querySelector<HTMLInputElement>('.nick:last-of-type input')?.focus());
  }

  protected removerNick(posicao: number) {
    this.nicks.update((ns) => ns.filter((_, i) => i !== posicao));
    this.exibido.update((e) => (e === posicao ? PELO_NOME : e > posicao ? e - 1 : e));
  }

  protected async salvar() {
    const dados = {
      nome: this.nome(),
      nicks: this.nicks(),
      nickExibido: this.nicks()[this.exibido()]?.trim() ?? '',
      nickComNome: this.comNome(),
      contato: this.contato(),
      origem: this.origem(),
      observacoes: this.observacoes(),
      nota: this.nota(),
      comentarioNota: this.comentarioNota(),
    };
    const cliente = this.cliente();
    this.salvando.set(true);
    const resposta = await this.avisos.tentar(cliente ? this.api.editarCliente(cliente.id, dados) : this.api.criarCliente(dados));
    this.salvando.set(false);
    if (!resposta) return;
    this.avisos.mostrar(cliente ? 'Cliente atualizado.' : 'Cliente cadastrado.');
    this.salvou.emit(resposta.valor);
  }
}
