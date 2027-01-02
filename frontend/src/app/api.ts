import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  Backup, Catalogo, Cliente, Compradores, Conta, ContaAcesso, DadosAutenticador, DadosCliente, Entrada, EnvioConvite, Identidade, Item, LinhaPainel, NovaLinha, Ordem, Painel, Parte, SituacaoAcesso, Status,
} from './modelos';

type Datas = Pick<Ordem, 'dataCriacao' | 'dataPrevista'>;

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);

  situacaoAcesso = () => this.get<SituacaoAcesso>('/acesso');
  entrar = (dados: { email: string; senha: string; codigo: string }) => this.post<Entrada | { pedeCodigo: true }>('/acesso/entrar', dados);
  sair = () => this.post<void>('/acesso/sair', {});
  criarPrimeiro = (dados: Identidade) => this.post<{ convite: string }>('/acesso/primeiro', dados);
  lerConvite = (convite: string) => this.post<Identidade>('/acesso/convite', { convite });
  ativarAcesso = (dados: { convite: string; senha: string }) => this.post<Entrada>('/acesso/ativar', dados);
  contaAcesso = () => this.get<ContaAcesso>('/acesso/conta');
  confirmarAcesso = (dados: { senha: string; codigo: string }) => this.post<ContaAcesso>('/acesso/confirmar', dados);
  trocarSenha = (senha: string) => this.put<void>('/acesso/senha', { senha });
  prepararAutenticador = () => this.post<DadosAutenticador>('/acesso/autenticador/preparar', {});
  trocarAutenticador = (dados: { segredo: string; codigo: string }) => this.put<{ codigos: string[] }>('/acesso/autenticador', dados);
  criarUsuario = (dados: Identidade) => this.post<EnvioConvite & { conta: ContaAcesso }>('/acesso/usuarios', dados);
  refazerConvite = (id: number) => this.post<EnvioConvite>(`/acesso/usuarios/${id}/convite`, {});
  excluirUsuario = (id: number) => this.delete<ContaAcesso>(`/acesso/usuarios/${id}`);

  listarItens = () => this.get<Item[]>('/itens');
  criarItem = (dados: FormData) => this.post<Item>('/itens', dados);
  editarItem = (id: number, dados: FormData) => this.put<Item>(`/itens/${id}`, dados);
  /** Só o preço; o resto do cadastro fica como está. */
  editarPreco = (id: number, valorVenda: number) => this.put<Item>(`/itens/${id}`, { valorVenda });
  excluirItem = (id: number) => this.delete<void>(`/itens/${id}`);

  ocultarItens = (ids: number[], oculto: boolean) => this.put<Item[]>('/itens/ocultos', { ids, oculto });

  listarBackups = () => this.get<Backup[]>('/backups');
  criarBackup = () => this.post<Backup[]>('/backups', {});
  restaurarBackup = (id: number, manterPrecos: boolean) => this.post<{ removidos: number }>(`/backups/${id}/restaurar`, { manterPrecos });

  compradoresDoItem = (id: number) => this.get<Compradores>(`/itens/${id}/compradores`);
  materiaisDoItem = (id: number) => this.get<Parte[]>(`/itens/${id}/materiais`);

  catalogo = () => this.get<Catalogo>('/catalogo');
  sincronizar = () =>
    this.post<{ novos: number; total: number; catalogo: Catalogo }>('/catalogo/sincronizar', {});
  editarUpgrade = (arma: string, upgrade: string, valor: number) =>
    this.put<Catalogo>('/catalogo/upgrades', { arma, upgrade, valor });

  listarClientes = () => this.get<Cliente[]>('/clientes');
  buscarCliente = (id: number | string) => this.get<Cliente>(`/clientes/${id}`);
  criarCliente = (dados: DadosCliente) => this.post<Cliente>('/clientes', dados);
  editarCliente = (id: number, dados: DadosCliente) => this.put<Cliente>(`/clientes/${id}`, dados);
  excluirCliente = (id: number) => this.delete<void>(`/clientes/${id}`);

  listarContas = () => this.get<Conta[]>('/contas');
  criarConta = (dados: Omit<Conta, 'id'>) => this.post<Conta>('/contas', dados);
  editarConta = (id: number, dados: Omit<Conta, 'id'>) => this.put<Conta>(`/contas/${id}`, dados);
  excluirConta = (id: number) => this.delete<void>(`/contas/${id}`);

  painel = (inicio: string, fim: string) => this.get<Painel>(`/painel?inicio=${inicio}&fim=${fim}`);

  arranjoPainel = () => this.get<LinhaPainel[] | null>('/painel/arranjo');
  gravarArranjoPainel = (linhas: LinhaPainel[]) => this.put<void>('/painel/arranjo', { linhas });

  listarOrdens = () => this.get<Ordem[]>('/ordens');
  buscarOrdem = (id: number | string) => this.get<Ordem>(`/ordens/${id}`);
  criarOrdem = (dados: Datas & { itens: NovaLinha[]; clienteId: number | null; observacoes: string }) => this.post<Ordem>('/ordens', dados);
  editarOrdem = (id: number, datas: Datas) => this.put<Ordem>(`/ordens/${id}`, datas);
  mudarObservacoes = (id: number, observacoes: string) => this.put<Ordem>(`/ordens/${id}/observacoes`, { observacoes });
  mudarCliente = (id: number, clienteId: number | null) => this.put<Ordem>(`/ordens/${id}/cliente`, { clienteId });
  mudarStatus = (id: number, status: Status) => this.put<Ordem>(`/ordens/${id}/status`, { status });
  excluirOrdem = (id: number) => this.delete<void>(`/ordens/${id}`);

  adicionarLinha = (ordemId: number, linha: NovaLinha) =>
    this.post<Ordem>(`/ordens/${ordemId}/itens`, linha);
  editarLinha = (id: number, dados: Partial<NovaLinha> & { atualizarValores?: true }) =>
    this.put<Ordem>(`/ordem-itens/${id}`, dados);
  /** Com "parte", só a arma ou só um attachment. Com "tirar", desfaz um lançamento errado. */
  lancar = (id: number, dados: { quantidade: number; contaId: number | null; parte?: string | number; tirar: boolean }) =>
    this.post<Ordem>(`/ordem-itens/${id}/lancamentos`, dados);
  guardarLinha = (id: number, contas: { contaId: number; quantidade: number }[]) => this.put<Ordem>(`/ordem-itens/${id}/contas`, { contas });
  excluirLinha = (id: number) => this.delete<Ordem>(`/ordem-itens/${id}`);

  /** Com "pago", registra também o pagamento do que está sendo entregue. */
  entregar = (linhaId: number, dados: { quantidade: number; contaId: number | null; pago: boolean }) =>
    this.post<Ordem>(`/ordem-itens/${linhaId}/entregas`, dados);
  editarEntrega = (id: number, quantidade: number, data: string) =>
    this.put<Ordem>(`/entregas/${id}`, { quantidade, data });
  excluirEntrega = (id: number) => this.delete<Ordem>(`/entregas/${id}`);

  registrarPagamento = (ordemId: number, valor: number) => this.post<Ordem>(`/ordens/${ordemId}/pagamentos`, { valor });
  editarPagamento = (id: number, valor: number, data: string) => this.put<Ordem>(`/pagamentos/${id}`, { valor, data });
  excluirPagamento = (id: number) => this.delete<Ordem>(`/pagamentos/${id}`);

  private get<T>(rota: string) {
    return firstValueFrom(this.http.get<T>(`/api${rota}`));
  }
  private post<T>(rota: string, corpo: unknown) {
    return firstValueFrom(this.http.post<T>(`/api${rota}`, corpo));
  }
  private put<T>(rota: string, corpo: unknown) {
    return firstValueFrom(this.http.put<T>(`/api${rota}`, corpo));
  }
  private delete<T>(rota: string) {
    return firstValueFrom(this.http.delete<T>(`/api${rota}`));
  }
}
