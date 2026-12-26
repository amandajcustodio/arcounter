import { Component, computed, input, output } from '@angular/core';
import { ReaisPipe, reais } from '../comum/reais';
import { Opcao, Seletor } from '../comum/seletor';
import { AMPLIFICADA, Arma, Item, ROTULO_SLOT, Upgrade } from '../modelos';

export interface Configuracao {
  attachments: number[];
  upgrades: string[];
}

/** Attachments e upgrades de uma arma, oferecendo só o que ARC Raiders permite para ela. */
@Component({
  selector: 'app-config-arma',
  imports: [Seletor, ReaisPipe],
  template: `
    <fieldset>
      <legend>Attachments <span class="apagado">{{ config().attachments.length }} de {{ arma().slots.length }}</span></legend>
      @if (encaixes().length) {
        <div class="encaixes">
          @for (e of encaixes(); track e.slot) {
            <div>
              <span class="rotulo">{{ e.nome }}</span>
              <app-seletor [rotulo]="e.nome" [opcoes]="e.opcoes" [valor]="e.escolhido" [desativado]="!!e.bloqueio"
                (mudou)="trocar(e.escolhido, $event)" />
              @if (e.bloqueio) { <p class="apagado">Bloqueado por {{ e.bloqueio }}.</p> }
            </div>
          }
        </div>
      } @else {
        <p class="apagado">{{ arma().nome }} não aceita attachments em ARC Raiders.</p>
      }
    </fieldset>

    @if (nivel() === amplificada) {
      <fieldset>
        <legend>Upgrades <span class="apagado">{{ config().upgrades.length }} de {{ arma().upgrades.length }} disponíveis</span></legend>
        <div class="upgrades">
        @for (u of upgrades(); track u.id) {
          <label class="upgrade" [class.inativo]="u.impedimento" [class.marcado]="u.marcado">
            <input type="checkbox" [checked]="u.marcado" [disabled]="!!u.impedimento" (change)="alternar(u)" />
            <span>
              <strong>{{ u.nome }}</strong>
              @if (u.valor) { <span class="mais">+ {{ u.valor | reais }}</span> }
              <small>{{ u.impedimento || u.descricao }}</small>
            </span>
          </label>
        }
        </div>
      </fieldset>
    }
  `,
  styles: `
    fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
    fieldset + fieldset { margin-top: 1.25rem; }
    legend { margin-bottom: 0.5rem; padding: 0; font-weight: 600; }
    legend span { font-weight: 400; margin-left: 0.5rem; }
    .encaixes, .upgrades { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(15rem, 100%), 1fr)); gap: 0.75rem; }
    .rotulo { display: block; margin-bottom: 0.3rem; color: var(--apagado); }
    .upgrade { display: flex; gap: 0.75rem; margin: 0; padding: 0.75rem; color: var(--texto); border: 1px solid var(--borda); border-radius: var(--raio); cursor: pointer; }
    .upgrade:hover:not(.inativo) { border-color: var(--borda-forte); }
    .upgrade.marcado { border-color: var(--amarelo); background: var(--realce); }
    .upgrade.inativo { color: var(--apagado); cursor: default; }
    .upgrade input { flex: none; margin-top: 0.15rem; }
    .mais { margin-left: 0.5rem; color: var(--amarelo); }
    small { display: block; font-size: 0.95rem; color: var(--apagado); }
  `,
})
export class ConfigArma {
  readonly arma = input.required<Arma>();
  readonly nivel = input.required<number | null>();
  /** Cadastro completo, de onde saem os attachments. */
  readonly itens = input.required<Item[]>();
  readonly config = input.required<Configuracao>();
  readonly mudou = output<Configuracao>();
  protected readonly amplificada = AMPLIFICADA;

  protected readonly encaixes = computed(() => {
    const { attachments, upgrades } = this.config();
    const ativos = this.arma().upgrades.filter((u) => upgrades.includes(u.id));
    return this.arma().slots.map((slot) => {
      const itens = this.itens().filter((i) => i.slot === slot && i.armas?.includes(this.arma().id));
      const opcoes: Opcao<number>[] = [
        { valor: 0, rotulo: 'Nenhum' },
        ...itens.map((i) => ({
          valor: i.id,
          rotulo: i.nome,
          detalhe: [i.descricao, i.valorVenda ? `+ ${reais(i.valorVenda)}` : ''].filter(Boolean).join(' · '),
          busca: i.nomeEn ?? '',
          foto: i.foto,
          enquadramento: i.enquadramento,
        })),
      ];
      return {
        slot,
        nome: ROTULO_SLOT[slot] ?? slot,
        opcoes,
        escolhido: itens.find((i) => attachments.includes(i.id))?.id ?? 0,
        bloqueio: ativos.find((u) => u.bloqueia.includes(slot))?.nome,
      };
    });
  });

  protected readonly upgrades = computed(() => {
    const { upgrades } = this.config();
    const nome = (id: string) => this.arma().upgrades.find((u) => u.id === id)?.nome ?? id;
    return this.arma().upgrades.map((u) => {
      const falta = u.requer.find((r) => !upgrades.includes(r));
      const conflito = u.conflita.find((c) => upgrades.includes(c));
      const marcado = upgrades.includes(u.id);
      let impedimento = '';
      if (!marcado && falta) impedimento = `Exige ${nome(falta)}.`;
      else if (!marcado && conflito) impedimento = `Não pode ser usado com ${nome(conflito)}.`;
      return { ...u, marcado, impedimento };
    });
  });

  protected trocar(antigo: number, novo: number) {
    const { attachments, upgrades } = this.config();
    const outros = attachments.filter((a) => a !== antigo);
    this.mudou.emit({ upgrades, attachments: novo ? [...outros, novo] : outros });
  }

  protected alternar(upgrade: Upgrade) {
    const { attachments, upgrades } = this.config();
    if (!upgrades.includes(upgrade.id)) {
      // Tira o attachment do encaixe que o upgrade ocupa.
      const livres = attachments.filter(
        (id) => !upgrade.bloqueia.includes(this.itens().find((i) => i.id === id)?.slot ?? ''),
      );
      this.mudou.emit({ attachments: livres, upgrades: [...upgrades, upgrade.id] });
      return;
    }
    // Sai junto o que dependia dele.
    const restantes = upgrades.filter(
      (id) => id !== upgrade.id && !this.arma().upgrades.find((u) => u.id === id)?.requer.includes(upgrade.id),
    );
    this.mudou.emit({ attachments, upgrades: restantes });
  }
}
