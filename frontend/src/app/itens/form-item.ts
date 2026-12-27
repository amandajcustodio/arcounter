import { DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { Api } from '../api';
import { Avisos } from '../avisos';
import { CampoValor } from '../comum/campo-valor';
import { Janela } from '../comum/janela';
import { ReaisPipe } from '../comum/reais';
import { Opcao, Seletor } from '../comum/seletor';
import {
  AMPLIFICADA, ATTACHMENT, CATEGORIAS, Categoria, Catalogo, Enquadramento, Item, MaterialReceita, ROTULO_SLOT, rotuloNivel,
} from '../modelos';
import { Etapa, etapasDaReceita, somarEtapas } from './cadeia';
import { ConfigArma, Configuracao } from './config-arma';
import { FotoItem } from './foto-item';
import { Recorte } from './recorte';

const FORA_DO_CATALOGO = '';

/** Cadastro e edição de qualquer item. A categoria decide quais campos aparecem. */
@Component({
  selector: 'app-form-item',
  imports: [Janela, Seletor, CampoValor, Recorte, ConfigArma, ReaisPipe, FotoItem, DecimalPipe],
  templateUrl: './form-item.html',
})
export class FormItem implements OnInit {
  private readonly api = inject(Api);
  private readonly avisos = inject(Avisos);
  private readonly janela = viewChild.required(Janela);

  /** Sem item, é um cadastro novo. */
  readonly item = input<Item | null>(null);
  readonly novoAttachment = input(false);
  readonly itens = input.required<Item[]>();
  readonly catalogo = input.required<Catalogo>();
  readonly salvo = output<Item>();
  readonly fechou = output<void>();

  protected readonly attachment = ATTACHMENT;
  protected readonly amplificada = AMPLIFICADA;
  protected readonly categorias: Opcao<Categoria>[] = CATEGORIAS.map((c) => ({ valor: c, rotulo: c }));

  protected readonly categoria = signal<Categoria | null>(null);
  protected readonly subcategoria = signal<string | null>(null);
  protected readonly nome = signal('');
  protected readonly descricao = signal('');
  protected readonly valor = signal<number | null>(null);
  protected readonly rendimento = signal(1);
  protected readonly composicao = signal<MaterialReceita[]>([]);
  protected readonly armaId = signal<string>(FORA_DO_CATALOGO);
  protected readonly nivel = signal<number | null>(null);
  protected readonly config = signal<Configuracao>({ attachments: [], upgrades: [] });
  protected readonly slot = signal<string | null>(null);
  protected readonly compativeis = signal<string[]>([]);
  protected readonly enquadramento = signal<Enquadramento | null>(null);
  protected readonly arquivo = signal<File | null>(null);
  protected readonly previa = signal<string | null>(null);
  protected readonly removerFoto = signal(false);
  protected readonly salvando = signal(false);

  protected readonly arma = computed(() => this.catalogo().armas.find((a) => a.id === this.armaId()));
  private readonly doJogo = computed(() =>
    this.itens().find((i) => i.jogoId === `arma-${this.armaId()}-${this.nivel()}`),
  );
  /** Imagem que vai aparecer no card depois de salvar. */
  protected readonly foto = computed(() => {
    const item = this.item();
    if (this.previa()) return this.previa();
    if (item && !this.removerFoto()) return item.foto;
    return this.categoria() === 'Armas' ? (this.doJogo()?.foto ?? null) : null;
  });
  protected readonly podeRemoverFoto = computed(() => !!this.previa() || (!!this.item()?.fotoPropria && !this.removerFoto()));

  protected readonly armas = computed<Opcao<string>[]>(() => [
    ...this.catalogo().armas
      .map((a) => ({
        valor: a.id,
        rotulo: a.nome,
        grupo: a.tipo,
        foto: this.itens().find((i) => i.jogoId === `arma-${a.id}-${a.niveis[0]}`)?.foto ?? null,
      }))
      .sort((a, b) => a.grupo.localeCompare(b.grupo) || a.rotulo.localeCompare(b.rotulo)),
    { valor: FORA_DO_CATALOGO, rotulo: 'Arma fora do catálogo', grupo: 'Outras', foto: null },
  ]);
  protected readonly niveis = computed<Opcao<number>[]>(() =>
    (this.arma()?.niveis ?? [1, 2, 3, 4, AMPLIFICADA]).map((n) => ({
      valor: n,
      rotulo: n < AMPLIFICADA && this.arma()?.nivelUnico ? 'Nível único' : rotuloNivel(n),
    })),
  );
  protected readonly subcategorias = computed<Opcao<string>[]>(() =>
    [...new Set(this.itens().filter((i) => i.categoria === this.categoria()).map((i) => i.subcategoria))]
      .filter((s): s is string => !!s)
      .sort((a, b) => a.localeCompare(b))
      .map((s) => ({ valor: s, rotulo: s })),
  );
  protected readonly slots: Opcao<string>[] = Object.entries(ROTULO_SLOT).map(([valor, rotulo]) => ({ valor, rotulo }));
  protected readonly armasDoSlot = computed(() => this.catalogo().armas.filter((a) => a.slots.includes(this.slot() ?? '')));
  protected readonly materiais = computed<Opcao<number>[]>(() => {
    const usados = new Set(this.composicao().map((m) => m.itemId));
    return this.itens()
      .filter((i) => i.id !== this.item()?.id && !usados.has(i.id))
      .map((i) => ({
        valor: i.id,
        rotulo: i.nome,
        detalhe: i.subcategoria ?? i.categoria,
        busca: i.nomeEn ?? '',
        foto: i.foto,
        enquadramento: i.enquadramento,
      }));
  });
  private readonly porId = computed(() => new Map(this.itens().map((i) => [i.id, i])));
  /** Um passo por nível da arma, do primeiro até este, com a receita que está no formulário. */
  protected readonly etapas = computed(() => {
    const id = this.item()?.id;
    return etapasDaReceita(this.porId(), this.nome() || 'Este item', this.composicao(), id ? [id] : []);
  });
  protected readonly materiaisTotais = computed(() =>
    somarEtapas(this.etapas()).map((m) => {
      const item = this.porId().get(m.itemId ?? -1);
      return { ...m, foto: item?.foto ?? null, enquadramento: item?.enquadramento ?? null };
    }),
  );
  protected readonly valorComConfiguracao = computed(() => {
    const { attachments, upgrades } = this.config();
    const dosAttachments = this.itens().filter((i) => attachments.includes(i.id)).map((i) => i.valorVenda);
    const dosUpgrades = (this.arma()?.upgrades ?? []).filter((u) => upgrades.includes(u.id)).map((u) => u.valor);
    return [...dosAttachments, ...dosUpgrades].reduce((s, v) => s + v, this.valor() ?? 0);
  });

  ngOnInit() {
    const i = this.item();
    if (!i) {
      if (this.novoAttachment()) {
        this.categoria.set('Itens');
        this.subcategoria.set(ATTACHMENT);
      }
      return;
    }
    this.categoria.set(i.categoria);
    this.subcategoria.set(i.subcategoria);
    this.nome.set(i.nome);
    this.descricao.set(i.descricao);
    this.valor.set(i.valorVenda);
    this.rendimento.set(i.rendimento);
    this.composicao.set(i.composicao);
    this.armaId.set(i.arma ?? FORA_DO_CATALOGO);
    this.nivel.set(i.nivel);
    this.config.set({ attachments: i.attachments, upgrades: i.upgrades });
    this.slot.set(i.slot);
    this.compativeis.set(i.armas ?? []);
    this.enquadramento.set(i.enquadramento);
  }

  protected trocarCategoria(categoria: Categoria) {
    this.categoria.set(categoria);
    this.subcategoria.set(null);
  }

  protected trocarArma(id: string) {
    this.armaId.set(id);
    this.config.set({ attachments: [], upgrades: [] });
    const niveis = this.arma()?.niveis;
    if (niveis && !niveis.includes(this.nivel() ?? 0)) this.nivel.set(niveis[0]);
    this.preencherComJogo();
  }

  protected trocarNivel(nivel: number) {
    this.nivel.set(nivel);
    if (nivel !== AMPLIFICADA) this.config.update((c) => ({ ...c, upgrades: [] }));
    this.preencherComJogo();
  }

  /** Traz nome, tipo, descrição e receita da arma escolhida. */
  private preencherComJogo() {
    const modelo = this.doJogo();
    if (!modelo || modelo.id === this.item()?.id) return;
    this.nome.set(modelo.nome);
    this.subcategoria.set(modelo.subcategoria);
    this.descricao.set(modelo.descricao);
    this.composicao.set(modelo.composicao);
  }

  protected trocarSlot(slot: string) {
    this.slot.set(slot);
    this.compativeis.set(this.armasDoSlot().map((a) => a.id));
  }

  protected alternarCompativel(id: string) {
    this.compativeis.update((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  }

  protected adicionarMaterial(itemId: number) {
    const nome = this.itens().find((i) => i.id === itemId)!.nome;
    this.composicao.update((c) => [...c, { itemId, nome, quantidade: 1 }]);
  }

  protected mudarMaterial(indice: number, quantidade: number) {
    this.composicao.update((c) => c.map((m, i) => (i === indice ? { ...m, quantidade } : m)));
  }

  protected tirarMaterial(indice: number) {
    this.composicao.update((c) => c.filter((_, i) => i !== indice));
  }

  protected gastos(etapa: Etapa) {
    return etapa.materiais.map((m) => `${m.quantidade}x ${m.nome}`).join(', ') || 'Sem receita';
  }

  protected escolherFoto(campo: HTMLInputElement) {
    this.trocarPrevia(campo.files?.[0] ?? null);
    this.removerFoto.set(false);
    this.enquadramento.set(null);
  }

  protected tirarFoto(campo: HTMLInputElement) {
    campo.value = '';
    this.trocarPrevia(null);
    this.removerFoto.set(true);
    this.enquadramento.set(null);
  }

  private trocarPrevia(arquivo: File | null) {
    const anterior = this.previa();
    if (anterior) URL.revokeObjectURL(anterior);
    this.arquivo.set(arquivo);
    this.previa.set(arquivo ? URL.createObjectURL(arquivo) : null);
  }

  protected fechar() {
    this.janela().fechar();
  }

  protected aoFechar() {
    this.trocarPrevia(null);
    this.fechou.emit();
  }

  protected async salvar(evento: Event) {
    evento.preventDefault();
    const categoria = this.categoria();
    if (this.salvando()) return;
    if (!categoria) return this.avisos.mostrar('Escolha a categoria.', true);
    if (categoria === 'Armas' && !this.nivel()) return this.avisos.mostrar('Escolha o nível da arma.', true);

    const ehArma = categoria === 'Armas';
    const ehAttachment = categoria === 'Itens' && this.subcategoria() === ATTACHMENT;
    if (ehAttachment && !this.slot()) return this.avisos.mostrar('Escolha o encaixe do attachment.', true);
    const campos: Record<string, unknown> = {
      categoria,
      subcategoria: this.subcategoria() ?? '',
      nome: this.nome(),
      descricao: this.descricao(),
      valorVenda: this.valor() ?? 0,
      rendimento: this.rendimento(),
      composicao: this.composicao().map(({ itemId, nome, quantidade }) => ({ itemId, nome, quantidade })),
      enquadramento: this.enquadramento(),
      slot: ehAttachment ? this.slot() : '',
      armas: ehAttachment ? this.compativeis() : [],
      arma: ehArma ? this.armaId() : '',
      attachments: ehArma ? this.config().attachments : [],
      upgrades: ehArma ? this.config().upgrades : [],
      ...(ehArma && { nivel: this.nivel() }),
    };
    const dados = new FormData();
    for (const [campo, valor] of Object.entries(campos)) {
      dados.append(campo, typeof valor === 'object' ? JSON.stringify(valor) : String(valor));
    }
    const arquivo = this.arquivo();
    if (arquivo) dados.append('foto', arquivo);
    if (this.removerFoto()) dados.append('removerFoto', 'true');

    const item = this.item();
    this.salvando.set(true);
    const resposta = await this.avisos.tentar(item ? this.api.editarItem(item.id, dados) : this.api.criarItem(dados));
    this.salvando.set(false);
    if (!resposta) return;
    this.avisos.mostrar(item ? 'Item atualizado.' : 'Item cadastrado.');
    this.salvo.emit(resposta.valor);
    this.fechar();
  }
}
