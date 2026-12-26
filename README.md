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
- Os valores das ordens usam o valor de venda atual do item.
