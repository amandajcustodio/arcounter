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

O servidor local só aceita acesso do próprio computador, porque não há login.

## Publicação no Vercel

O `vercel.json` já configura o site e a API (`api/index.js`). O projeto no Vercel precisa de:

- um banco **Neon** conectado (cria a variável `DATABASE_URL`);
- um armazenamento **Blob** com acesso público conectado, para as fotos.

As tabelas são criadas sozinhas no primeiro acesso. Os dados online são separados dos locais.

**Atenção:** a versão online não tem senha. Quem tiver o link pode ver, alterar e apagar tudo.

## Regras

- A quantidade entregue é a soma do histórico; editar ou excluir uma entrega recalcula o que falta.
- Não dá para entregar mais do que falta, nem reduzir a quantidade pedida abaixo do que já foi entregue.
- Um item que está em alguma ordem não pode ser excluído do cadastro.
- Uma ordem pode ter um cliente. Excluir o cliente não apaga as ordens dele; elas ficam sem cliente.
- O total comprado por um cliente soma as ordens dele, menos as canceladas. O sistema não registra pagamentos.
- Um item oculto sai do catálogo e da escolha de itens, mas continua nas ordens e receitas em que já está.
  Uma arma é ocultada com todos os níveis.
- Os valores ficam gravados na ordem quando o item é adicionado. Mudar o cadastro não altera ordens existentes;
  ao editar o item na ordem, dá para trazer os preços atuais do catálogo.
- O valor de uma arma é o dela mais o dos attachments e upgrades escolhidos.
- Os materiais de uma arma incluem os dos níveis anteriores. Itens feitos em lote, como munição, contam lotes inteiros.
- Em uma arma com attachments, a arma e cada attachment são marcados separados. A arma só conta como concluída, inclusive
  no valor atingido, quando todos estão prontos. Os upgrades seguem a arma.
- O que foi entregue conta como concluído. O contrário não: dá para concluir antes de entregar.
- O status avança sozinho com a fabricação, menos quando a ordem está Pausada, Cancelada ou foi concluída à mão.
- Ordens Concluídas e Canceladas guardam os nomes e as receitas de quando foram encerradas.
- No dashboard, itens lançados são os adicionados às ordens no período, inclusive nas canceladas.
  Os pendentes, concluídos e o valor atingido não contam ordens canceladas.
- No banco e na API, todo valor em dinheiro é um número inteiro de centavos.
