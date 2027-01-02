# ARCounter

Cadastro de itens e ordens de serviço (metas da semana) para ARC Raiders.
Angular 21 no frontend; Node.js, Express e Postgres no backend.

## Como usar

Precisa do Node.js 24 ou mais novo (ou 22.13+). O banco local já vem embutido (PGlite).

```
npm install     # só na primeira vez; instala backend e frontend
npm start       # compila o site e abre o servidor
```

Depois, acesse http://localhost:3000.

| Comando | Para quê |
| --- | --- |
| `npm run dev` | Desenvolvimento, com atualização automática em http://localhost:4200 |
| `npm test` | Testes da API |
| `npm run teste` | Ambiente de teste: http://127.0.0.1:3001/teste já entra com um usuário de teste e dados de exemplo |
| `npm run catalogo --prefix backend` | Atualiza a cópia do catálogo de ARC Raiders que acompanha o sistema |

## Dados de ARC Raiders

A Embark não oferece uma API pública. O catálogo cruza três bases da comunidade:

| Fonte | O que vem dela |
| --- | --- |
| [MetaForge](https://metaforge.app/arc-raiders) | Lista de itens e imagens. Exige crédito visível, que está no rodapé do site |
| [ArcTracker](https://arctracker.io) | Receitas, custos de cada nível, attachments compatíveis e nomes em português |
| [ARC Raiders Wiki](https://arcraiders.wiki) | Upgrades (materiais, pré-requisitos e conflitos), encaixes e moedas |

- No primeiro uso, o cadastro é preenchido com a cópia em `backend/src/catalogo/arc-raiders.json`.
- O botão "Buscar novidades", no Catálogo, busca os dados atuais. Ele não troca os campos
  que você editou nem traz de volta um item que você excluiu ou ocultou.
- Antes de cada atualização, um backup é guardado no banco (ficam os 10 mais recentes). Em "Backups", no Catálogo, dá para
  voltar a um deles ou baixar o arquivo. Voltar recupera só o catálogo: as ordens não mudam, e as fotos ficam as atuais.
  Os preços e ocultos atuais também ficam, a não ser que você desmarque essa opção.
- Os nomes aparecem em português. Os oficiais vêm do ArcTracker; os que as fontes só têm em inglês (quase todos cosméticos
  e upgrades) estão em `backend/src/catalogo/traducoes.json`. Depois de mudar esse arquivo, aumente `VERSAO_TRADUCAO` em
  `traduzir.js` para o cadastro ser traduzido de novo. A busca também aceita o nome em inglês.
- O que faltar ou divergir nas fontes aparece como aviso no Catálogo, sem ser completado com um palpite.
- O jogo não tem valores em reais: os itens entram sem valor, e o preço em moedas aparece só nos detalhes.

## Onde ficam os dados

No computador, em `backend/data/`: o banco (`banco/`) e as fotos (`uploads/`).
Para fazer backup, pare o servidor e copie essa pasta.

O servidor local só aceita acesso do próprio computador, e nele o primeiro usuário é criado pela própria tela.

O ambiente de teste tem um banco só dele, em `backend/data/teste/`. Para recomeçar do zero, pare o servidor de teste e apague essa
pasta. A entrada sem senha existe só no `backend/scripts/teste.js`, que não vai para o site.

## Publicação no Vercel

O `vercel.json` já configura o site e a API (`api/index.js`). O projeto no Vercel precisa de:

- um banco **Neon** conectado (cria a variável `DATABASE_URL`);
- um armazenamento **Blob** com acesso público conectado, para as fotos.

As tabelas são criadas sozinhas no primeiro acesso. Os dados online são separados dos locais.

Depois de publicar pela primeira vez, crie o primeiro usuário com o comando abaixo, na pasta `backend` e com a `DATABASE_URL`
do site no ambiente. Até ele ativar o acesso, ninguém entra.

    npm run usuario -- "Nome da Pessoa" email@exemplo.com https://endereco-do-site

Para o sistema mandar os links por e-mail, crie no Vercel as variáveis `EMAIL_USUARIO` (um Gmail) e `EMAIL_SENHA` (uma "senha de
app" desse Gmail). Para outro serviço, informe também `EMAIL_SERVIDOR` (porta 465). Sem elas, o link aparece na tela para copiar.

## Acesso

- Para entrar, são necessários e-mail, senha e um código do app de autenticação (ou um dos 8 códigos de recuperação).
  Cada código vale uma vez. A sessão dura 30 dias.
- Cada usuário tem os próprios dados: ordens (numeradas a partir de 1), clientes, contas, preços, catálogo e backups.
  No banco, eles ficam em um schema separado, `dados_<id do usuário>`. O que existia antes do login é do primeiro usuário.
- O primeiro usuário é o administrador. Em "Acesso" (no alto da tela), ele adiciona e exclui os outros, sem ver os dados
  deles. Excluir um usuário apaga tudo o que é dele.
- Todo usuário recebe um link, que vale 7 dias e uma única vez. Com ele, cria a senha e já entra, mas só vê os dados depois
  de ligar o app de autenticação.
- Quem perder o celular entra com um código de recuperação e troca o app em "Acesso". Sem os códigos, o administrador cria
  um link novo, e os dados continuam. Se foi o administrador quem perdeu, rode de novo o comando acima com o e-mail dele.
- Dez tentativas erradas em 15 minutos bloqueiam aquele endereço de internet até o tempo passar.
- As fotos dos itens ficam em endereços públicos, sem login.

## Regras

- A quantidade entregue é a soma do histórico; editar ou excluir uma entrega recalcula o que falta.
- Não dá para entregar mais do que falta, nem reduzir a quantidade pedida abaixo do que já foi entregue.
- Um item que está em alguma ordem não pode ser excluído do cadastro.
- Uma ordem pode ter um cliente. Excluir o cliente não apaga as ordens dele; elas ficam sem cliente.
- Um cliente pode ter vários nicks e aparecer pelo nome, por um deles ou pelos dois ("Nome - Nick"), em todo o sistema, inclusive nas ordens antigas e no PDF.
  A busca encontra por qualquer um.
- Na ficha de um item do catálogo, "Quem já comprou" lista os clientes, sem contar ordens canceladas. Uma arma junta todos os
  níveis, e um attachment conta também quando foi encaixado em uma arma.
- O total comprado por um cliente soma as ordens dele, menos as canceladas, pagas ou não.
- O que foi fabricado é lançado em uma conta do jogo (ou sem conta, para informar depois). Um lançamento errado é desfeito na
  mesma janela, em "Tirar (corrigir)".
- A entrega diz de qual conta o item saiu e diminui o que há nela, mas não o total lançado, que é o que conclui a ordem.
  Corrigir ou excluir a entrega devolve para a mesma conta. Só dá para entregar o que já foi lançado; em uma arma, só as unidades com todas as peças.
- A soma das contas não passa do que foi lançado e ainda não foi entregue (em uma arma, conta a arma, mesmo que faltem attachments).
  Excluir uma conta não mexe nas ordens, só tira o que estava guardado nela.
- O histórico, no fim da página da ordem, registra o que acontece com os itens (adicionar, editar, remover, lançar, guardar e
  entregar), os pagamentos e as mudanças de status. Do que aconteceu antes de
  o histórico existir, aparecem só a entrada dos itens e as entregas.
- Os filtros da lista de ordens valem até fechar a aba do navegador.
- Um item oculto sai do catálogo e da escolha de itens, mas continua nas ordens e receitas em que já está.
  Uma arma é ocultada com todos os níveis.
- Os valores ficam gravados na ordem quando o item é adicionado. Mudar o cadastro não altera ordens existentes;
  ao editar o item na ordem, dá para trazer os preços atuais do catálogo.
- O valor de uma arma é o dela mais o dos attachments e upgrades escolhidos.
- Os materiais de uma arma incluem os dos níveis anteriores. Itens feitos em lote, como munição, contam lotes inteiros.
- A arma, cada amplificação (upgrade) e cada attachment podem ser lançados separados. A arma só conta como concluída, inclusive
  no valor atingido, quando todos estão prontos.
- Dá para concluir uma ordem antes de entregar. Quando ela está Concluída e tudo foi entregue, passa a aparecer como "Entregue",
  em uma aba própria e no dashboard; não é um status que se escolhe, e excluir uma entrega desfaz.
- O pagamento é da ordem, em parte ou tudo, e não depende das entregas. Ao entregar, o sistema pergunta se também dá baixa no
  valor entregue (até o que falta pagar). Não dá para registrar mais do que falta. Excluir a entrega não exclui o pagamento.
- A ordem nova começa Em andamento; Pendente só quando se escolhe.
- O status avança sozinho com a fabricação, menos quando a ordem está Pausada, Cancelada ou foi concluída à mão.
- Ordens Concluídas e Canceladas guardam os nomes e as receitas de quando foram encerradas.
- O dashboard é montado pelo usuário, em "Personalizar": linhas de 1 a 6 colunas, com blocos que mostram um dado como número,
  gráfico ou tabela. O mesmo dado pode se repetir. O arranjo fica gravado por usuário e vale em qualquer aparelho.
- No dashboard, fabricados são os lançados nas contas, e itens lançados são os adicionados às ordens no período, inclusive nas canceladas.
  Os pendentes, concluídos e o valor atingido não contam ordens canceladas.
- Os fabricados e os entregues do período contam pelo dia em que foram marcados ou entregues, também nas canceladas, com o valor
  que o item tem na ordem. Uma arma conta como fabricada no dia em que fica completa. Desmarcar tira dos registros mais novos.
  O que já estava fabricado antes de o sistema guardar o dia fica fora dos períodos, e o dashboard avisa quanto é.
- No banco e na API, todo valor em dinheiro é em centavos. Preços, totais e pagamentos aceitam até 4 casas em reais: R$ 0,416 são
  41.6 centavos. Nada é arredondado, mas uma diferença menor que 1 centavo entre o pago e o devido conta como acertada.
