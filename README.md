# Sistema de Orçamentos e Separação

Controle de orçamentos de compra de peças e separação do almoxarifado da oficina, para as empresas JR e B&B.

- **Site:** Next.js, publicado na Vercel (plano gratuito)
- **Banco de dados e login:** Supabase (plano gratuito)
- **Especificação:** documento "Especificação: Sistema de Orçamentos e Separação" no projeto

## Etapas

| Etapa | Conteúdo | Situação |
| --- | --- | --- |
| 1 | Login, usuários, veículos, orçamentos, leitura do texto do Cilia, comparativo de fornecedores, importação da planilha antiga | pronta |
| 2 | Almoxarifado: separação por P.V no Tiny (JR e B&B), fotos, transferência almoxarifado → Oficina, relatórios | a fazer |
| 3 | Dashboard e backup diário | a fazer |

## Como colocar no ar (uma vez)

### 1. Banco de dados no Supabase

1. Em [supabase.com](https://supabase.com), crie um projeto (região São Paulo).
2. Abra **SQL Editor → New query**, cole todo o conteúdo de `supabase/migrations/0001_orcamentos.sql` e clique em **Run**.
3. Em **Authentication → Sign In / Providers → Email**, desligue **Allow new users to sign up**. Assim só quem você cadastrar entra.
4. Em **Authentication → Users → Add user → Create new user**, crie o seu usuário (marque *Auto Confirm User*). O primeiro usuário vira administrador automaticamente. Os próximos você cria pela tela **Usuários** do sistema.
5. Em **Project Settings → API Keys**, copie a *Project URL*, a *publishable key* e a *secret key*.

### 2. Site na Vercel

1. Em [vercel.com](https://vercel.com) → **Add New → Project**, importe o repositório `sistema-orcamentos`.
2. Em **Environment Variables**, cadastre as três variáveis de `.env.example` com os valores do Supabase.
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
