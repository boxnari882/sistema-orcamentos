# Sistema de Orçamentos e Separação

Controle de orçamentos de compra de peças e separação do almoxarifado da oficina, para as empresas JR e B&B.

- **Site:** Next.js, publicado na Vercel (plano gratuito)
- **Banco de dados e login:** Supabase (plano gratuito)
- **Especificação:** documento "Especificação: Sistema de Orçamentos e Separação" no projeto

## Etapas

| Etapa | Conteúdo | Situação |
| --- | --- | --- |
| 1 | Login, usuários, veículos, orçamentos, leitura do texto do Cilia, comparativo de fornecedores, importação da planilha antiga | pronta |
| 2 | Almoxarifado: separação por P.V no Tiny (JR e B&B), fotos, transferência almoxarifado → Oficina, relatórios | pronta |
| 3 | Dashboard | pronta |

## Como colocar no ar (uma vez)

### 1. Banco de dados no Supabase

1. Em [supabase.com](https://supabase.com), crie um projeto (região São Paulo).
2. Abra **SQL Editor → New query**, cole todo o conteúdo de `supabase/migrations/0001_orcamentos.sql` e clique em **Run**. Depois faça o mesmo com `0002_almoxarifado.sql`, `0003_insumos.sql`, `0004_separacao_parcial.sql`, `0005_ambas_empresas.sql` e `0006_pedidos_placa.sql` (cada arquivo uma única vez, em ordem).
3. Em **Authentication → Sign In / Providers → Email**, desligue **Allow new users to sign up**. Assim só quem você cadastrar entra.
4. Em **Authentication → Users → Add user → Create new user**, crie o seu usuário (marque *Auto Confirm User*). O primeiro usuário vira administrador automaticamente. Os próximos você cria pela tela **Usuários** do sistema.
5. Em **Project Settings → API Keys**, copie a *Project URL*, a *publishable key* e a *secret key*.

### 2. Site na Vercel

1. Em [vercel.com](https://vercel.com) → **Add New → Project**, importe o repositório `sistema-orcamentos`.
2. Em **Environment Variables**, cadastre as variáveis de `.env.example`: as três do Supabase e os tokens da API v2 do Tiny (`TINY_TOKEN_JR` e `TINY_TOKEN_BB`).
3. Clique em **Deploy**. A cada mudança enviada ao GitHub, a Vercel publica sozinha.

## Desenvolvimento

```bash
cp .env.example .env.local   # preencha com os valores do Supabase
npm install
npm run dev                  # http://localhost:3000
npm test                     # testes da leitura do Cilia e da planilha
```

## Formato do texto do Cilia

Tabela separada por tabulação, com 7 colunas (a linha de cabeçalho é ignorada):

```
QTD	CÓDIGO	TÍTULO	FORNECIMENTO	PREÇO	DESCONTO	PREÇO LÍQUIDO
1	1424228	AMORTECEDOR DIANT DA SUSP DA CABINE	Oficina	R$ 1.205,49	-	R$ 580,00 ↓
```

O formato antigo de 6 colunas (sem DESCONTO) também é aceito.

## Almoxarifado e Tiny

- A busca pela placa procura nos orçamentos do veículo e no campo Observações dos pedidos de venda do Tiny (JR e B&B, últimos 120 dias). Os pedidos lidos ficam guardados em `pedidos_tiny`; só a primeira busca é demorada.
- A separação usa a API v2 do Tiny, com um token por empresa (`TINY_TOKEN_JR`, `TINY_TOKEN_BB`).
- Ao finalizar, cada item bipado tem uma **saída** no depósito de origem e uma **entrada** no depósito de destino, com o P.V na observação. Os nomes dos depósitos ficam na tabela `empresas` (padrão: `almoxarifado` → `Oficina`) e precisam ser iguais aos do Tiny.
- Cada lançamento é gravado em `movimentos_estoque`. Repetir a finalização nunca lança duas vezes. O estorno faz o movimento contrário.
- Os itens de orçamento com o mesmo P.V (e mesma empresa) passam para SEPARADO.
- A quantidade separada de cada item é bipada ou ajustada com os botões + e −. Quando chega à quantidade do pedido, o item fica confirmado (verde).
- Se finalizar com quantidade faltando, o sistema avisa quais itens conferir, transfere só o que foi separado e a separação fica **Separada parcial**. Ao completar, **Regularizar** transfere só a diferença.
- O comprovante lista apenas os itens separados.
- Cada item transferido tem o botão **Estornar**, que desfaz só ele no Tiny; **Estornar tudo** desfaz a separação inteira. Itens estornados ficam amarelos, marcados como ESTORNADO, até serem separados de novo.

## Dashboard

- Indicadores: orçamentos em aberto, evolução geral, itens a pedir (com valor) e itens parados há 7 dias ou mais.
- Prioridades: itens em PEDIR ou AGUARDAR há mais tempo, com os orçamentos prioritários primeiro.
- A pedir por fornecimento, separações finalizadas por dia (últimos 14 dias) e evolução de cada orçamento.
- Filtros por empresa e para incluir arquivados.

## Separação de insumos

- Em **Almoxarifado → Separação de insumos**, o SKU bipado é buscado no Tiny (nome, foto e saldo no depósito `Uso e Consumo`) e entra no catálogo de insumos da empresa.
- O catálogo mostra só os insumos com saldo no depósito de insumos (marque "sem saldo" para ver todos). O botão **Atualizar saldos** consulta o Tiny de novo.
- Ao retirar, cada item tem saída em `Uso e Consumo` e entrada em `Oficina`, com o número da retirada e quem retirou na observação. Há comprovante e estorno.
- O nome do depósito de insumos fica em `empresas.deposito_insumos`.
