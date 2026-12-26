import { DecimalPipe } from '@angular/common';
import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { Item } from '../modelos';
import { FotoItem } from './foto-item';

const CATEGORIAS_SUGERIDAS = [
  'Arma',
  'Uso rápido',
  'Munição',
  'Modificação',
  'Escudo',
  'Aumento',
  'Material',
  'Projeto',
  'Chave',
];

@Component({
  selector: 'app-itens',
  imports: [DecimalPipe, FotoItem],
  templateUrl: './itens.html',
})
export class ItensPagina {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);
  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');

  protected readonly itens = signal<Item[] | null>(null);
  protected readonly busca = signal('');
  protected readonly categoria = signal('');

  /** Formulário aberto: null = fechado; item null = cadastro novo. */
  protected readonly formulario = signal<{ item: Item | null } | null>(null);
  protected readonly previa = signal<string | null>(null);
  protected readonly removerFoto = signal(false);
  protected readonly salvando = signal(false);

  protected readonly categorias = computed(() =>
    [...new Set((this.itens() ?? []).map((i) => i.categoria))].sort((a, b) => a.localeCompare(b)),
  );
  protected readonly sugestoes = computed(() => [
    ...new Set([...CATEGORIAS_SUGERIDAS, ...this.categorias()]),
  ]);
  protected readonly visiveis = computed(() => {
    const termo = this.busca().trim().toLowerCase();
    // Se a última peça da categoria filtrada sumiu, o filtro deixa de valer.
    const categoria = this.categorias().includes(this.categoria()) ? this.categoria() : '';
    return (this.itens() ?? []).filter(
      (i) => i.nome.toLowerCase().includes(termo) && (!categoria || i.categoria === categoria),
    );
  });

  constructor() {
    this.carregar();
  }

  protected abrir(item: Item | null) {
    this.removerFoto.set(false);
    this.formulario.set({ item });
    this.dialogo().nativeElement.showModal();
  }

  protected fechar() {
    this.dialogo().nativeElement.close();
  }

  protected aoFechar() {
    this.trocarPrevia(null);
    this.formulario.set(null);
  }

  protected escolherFoto(campo: HTMLInputElement) {
    this.trocarPrevia(campo.files?.[0] ?? null);
    this.removerFoto.set(false);
  }

  protected tirarFoto(campo: HTMLInputElement) {
    campo.value = '';
    this.trocarPrevia(null);
    this.removerFoto.set(true);
  }

  protected async salvar(evento: Event) {
    evento.preventDefault();
    const aberto = this.formulario();
    if (!aberto || this.salvando()) return;

    const dados = new FormData(evento.target as HTMLFormElement);
    // Sem arquivo escolhido, o navegador manda um arquivo vazio.
    if (!(dados.get('foto') as File).size) dados.delete('foto');
    if (this.removerFoto()) dados.set('removerFoto', 'true');

    this.salvando.set(true);
    const salvo = await this.avisos.tentar(
      aberto.item ? this.api.editarItem(aberto.item.id, dados) : this.api.criarItem(dados),
    );
    this.salvando.set(false);
    if (!salvo) return;

    this.fechar();
    this.avisos.mostrar(aberto.item ? 'Item atualizado.' : 'Item cadastrado.');
    await this.carregar();
  }

  protected async excluir(item: Item) {
    if (!(await this.avisos.confirmar(`Excluir ${item.nome}?`, 'O item sai do cadastro de vez.'))) return;
    if (await this.avisos.tentar(this.api.excluirItem(item.id))) {
      this.avisos.mostrar('Item excluído.');
      await this.carregar();
    }
  }

  private async carregar() {
    const resposta = await this.avisos.tentar(this.api.listarItens());
    if (resposta) this.itens.set(resposta.valor);
  }

  private trocarPrevia(arquivo: File | null) {
    const anterior = this.previa();
    if (anterior) URL.revokeObjectURL(anterior);
    this.previa.set(arquivo ? URL.createObjectURL(arquivo) : null);
  }
}
