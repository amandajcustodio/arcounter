import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Estrelas } from '../comum/estrelas';
import { Janela } from '../comum/janela';
import { Cliente } from '../modelos';

/** Cadastrar ou editar um cliente. */
@Component({
  selector: 'app-form-cliente',
  imports: [Janela, Estrelas],
  template: `
    <app-janela [titulo]="cliente() ? 'Editar cliente' : 'Novo cliente'" (fechou)="fechou.emit()">
      <form class="formulario" (submit)="$event.preventDefault(); salvar()">
        <div>
          <label for="cliente-nome">Nome</label>
          <input id="cliente-nome" required maxlength="100" autocomplete="off" [value]="nome()" (input)="nome.set($any($event.target).value)" />
        </div>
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
})
export class FormCliente implements OnInit {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);

  /** Sem cliente, cadastra um novo. */
  readonly cliente = input<Cliente | null>(null);
  readonly salvou = output<Cliente>();
  readonly fechou = output<void>();

  protected readonly nome = signal('');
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
    this.contato.set(cliente.contato);
    this.origem.set(cliente.origem);
    this.observacoes.set(cliente.observacoes);
    this.nota.set(cliente.nota);
    this.comentarioNota.set(cliente.comentarioNota);
  }

  protected async salvar() {
    const dados = {
      nome: this.nome(),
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
