---
name: verify
description: Verificação ponta a ponta local da plataformaADM. Sobe um PostgreSQL descartável, a API (legado na 3001 ou o sistema novo) e o painel Next.js (3000), confere as portas, prepara dados fictícios, percorre os fluxos no navegador ou chamando a API como o ERP chamaria (com X-ERP-Versao) e registra a evidência no formato do relatório. Use quando um critério de aceite pedir verificação no navegador ou chamada real, ao fim de uma série de specs ou quando o usuário pedir.
---

# Skill `verify` — verificação ponta a ponta

> Caminhos com `@/` são relativos a `.agent/`. Comandos rodam na raiz do repositório, salvo indicação. Portas e comandos de subida: `CLAUDE.md`.

## 0. Quando usar

| Situação | Verificação |
|----------|-------------|
| Critério de aceite da spec pede o navegador (login, sessão, telas do painel, páginas públicas de contratação/renovação) ou chamada como o ERP | Ao concluir a spec |
| Série de specs ou migração de um módulo | **Uma vez**, ao concluir a última spec, com o roteiro da verificação final |
| Pedido do usuário | Quando ele pedir |
| Spec sem critério de navegador, fora de série | Não rode; os testes cobrem. Ofereça a verificação no resumo final |
| Trilha leve (`@/AGENT.md` §3.2) | Não rode, salvo pedido |

- O comportamento que só aparece com painel, repasse `/api` e API **juntos** é o motivo desta skill.
- **Não substitui** os testes da skill `tdd`. Se a verificação achar um bug, ele ganha um teste que o reproduz.
- Mudança só de API, sem tela: verifique com `curl` (ou o OpenAPI do `/v2`, quando existir), sem navegador.
- Tela nova: a comparação visual com o design é da skill `design` §3. Esta skill confere **comportamento**.

## 1. Preparar o ambiente

### 1.1. Conferir as portas

Painel na **3000**, API do legado na **3001** (variável `PORT`), PostgreSQL descartável numa porta alta (ex.: **55432**). A porta do `apps/api` fica no `CLAUDE.md` quando a fase 0 a definir.

```bash
# Linux / Mac: quem está escutando nas portas do projeto?
lsof -i :3000 -i :3001 -i :55432 | grep LISTEN
```
```powershell
# Windows (PowerShell)
Get-NetTCPConnection -LocalPort 3000,3001,55432 -State Listen -ErrorAction SilentlyContinue
```

- Porta ocupada por **algo seu** de uma sessão anterior: reaproveite se for o mesmo serviço.
- Porta ocupada por **outro programa**: não derrube; avise o usuário.

### 1.2. Banco descartável

```bash
# PostgreSQL vazio só para esta verificação
docker run --name pg-verify -e POSTGRES_PASSWORD=teste -e POSTGRES_DB=verify -p 55432:5432 -d postgres:16
```

Crie as tabelas pelo caminho que o projeto usa naquele momento (migrações, depois da fase 0; antes disso, `prisma db push` **só** neste banco descartável, com `DATABASE_URL` **e** `DIRECT_URL` exportadas — skill `migration` §0).

> ⚠️ **A API do legado usa `dotenv.config({ override: true })` (`apps/server/src/main.ts`): o `apps/server/.env` VENCE as variáveis que você exportar.** Exportar `DATABASE_URL` não basta para apontar a API para o banco descartável. Antes de subir o legado, **pergunte ao usuário** se o `apps/server/.env` local aponta para um banco descartável e usa chaves de **teste** (Stripe `sk_test`, Asaas sandbox, sem token real da Focus). Nunca abra o `.env` para conferir (`@/AGENT.md` §6.3). Sem confirmação, marque como "não verificado".

### 1.3. Subir a stack (com confirmação do usuário, `@/AGENT.md` §6.2)

```bash
npm run dev:server        # API do legado (nodemon), porta 3001
```
```bash
npm run dev               # painel Next.js, porta 3000; encontra a API por SERVER_URL (padrão http://localhost:3001)
```

Confira: `curl -s http://localhost:3001/...` numa rota pública (ex.: a de planos) responde, e `http://localhost:3000/login` abre.

### 1.4. Dados de teste

- O banco descartável nasce vazio: crie admin, planos e clientes pelo **seed** (`npm run db:seed`, com confirmação) ou pelo próprio painel, **com dados fictícios** (e-mail `@example.com`, CNPJ/CPF de teste).
- Licença de teste para simular o ERP: crie pelo painel; a chave de ativação é dado de teste, mas **não** a escreva no relatório.
- **Nunca** use conta, chave ou dado de cliente real. **Nunca** registre senha ou token no relatório.

## 2. Percorrer os fluxos

1. **Monte o roteiro antes de começar**, como tabela `# · Fluxo · Resultado esperado`, a partir dos critérios de aceite e, numa série, da verificação final do roteiro (`@/specs/{módulo}/ROTEIRO-IMPLEMENTACAO.md`).
2. **Painel (navegador):** prefira ler texto e estado da página a tirar screenshot; screenshot só como evidência final de um fluxo visual. A cada fluxo, confira o console e as requisições de rede (4xx/5xx inesperados, chamadas repetidas, dado sensível no corpo).
3. **ERP (sem navegador):** chame a API como o ERP chamaria, com os cabeçalhos que ele manda (`X-ERP-Versao` quando a rota exigir) e o token obtido na conexão. Confira status, corpo (formato antigo nas rotas `/erp/*`) e efeito no banco descartável.
   ```bash
   # Exemplo: o ERP conectando (dados fictícios; a chave vem do banco descartável, não do relatório)
   curl -s -X POST http://localhost:3001/erp/conectar \
     -H 'Content-Type: application/json' -H 'X-ERP-Versao: 0.0.0-teste' \
     -d '{"chave":"<chave-de-teste>","hwid":"hwid-verificacao"}'
   ```
4. **Sessões e segurança:** login errado, login certo, sair e entrar; página do painel sem sessão → `/login`; página pública abre sem login; rota do ERP com licença revogada → recusada.
5. **API fora do ar:** pare a API e confira que o painel mostra erro em vez de tela branca (achado B3).

### 2.1. Limite de tentativas (`@/AGENT.md` §7)

- Uma ação (clique, subir um serviço, `curl`) falhou duas vezes com o mesmo sintoma: pare. Se for ambiente (Docker ausente, porta, `.env` não confirmado), marque o fluxo como "Não verificado" com o motivo e passe para o próximo.
- Não espere em laço por um serviço que não sobe: leia o log uma vez e reporte.

## 3. Achou um problema

- **Bug no escopo da spec ativa:** escreva primeiro o teste que o reproduz (skill `tdd`). Depois corrija e verifique de novo.
- **Bug em outro módulo ou no legado fora do escopo:** é divergência (skill `doc` §5). Pare, descreva o fluxo, o esperado e o observado, e pergunte.
- **Não "conserte" o roteiro** para o fluxo passar. Se o esperado estava errado, isso é decisão do usuário.

## 4. Encerrar

- Pare só o que **você** subiu (API, painel).
- `docker rm -f pg-verify` (o contêiner que você criou) e `unset DATABASE_URL DIRECT_URL`.
- Nunca mexa no banco de produção, de homologação ou no `.env` de ninguém.

## 5. Relatório

```markdown
### Verificação ponta a ponta — <spec ou série>
- Ambiente: painel 3000 → API <legado 3001 | apps/api :porta> → PostgreSQL descartável, commit `<hash>`
- Contas e dados: <perfis usados> (fictícios; senhas e chaves não registradas; banco descartável apagado)

| # | Fluxo | Esperado | Resultado | Evidência |
|---|-------|----------|-----------|-----------|
| 1 | Admin faz login e abre Clientes | Lista aparece, sem erro no console | ✅ | texto lido da página |
| 2 | ERP conecta com licença revogada | `403` com o código de licença revogada | ✅ | status e corpo do curl |

- Console e rede: sem erros | <lista>
- Achados: <bug, onde, teste que o reproduz, status>
- Não verificado: <fluxo> — <motivo> (ex.: `.env` local não confirmado como descartável)
```

Fluxo **não verificado** que é critério de aceite mantém a spec em `active/` (skill `doc` §6). Diga o motivo e o que falta.
