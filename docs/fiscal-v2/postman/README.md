# Postman · Fiscal NotaBig

Coleção e ambiente para testar as 6 rotas `/v2/fiscal/*` (roteiro em `../11-roteiro-de-testes-fiscal.md`).

| Arquivo | O que é |
|---------|---------|
| `fiscal-notabig.postman_collection.json` | 37 requisições em 7 pastas, cada uma com testes automáticos |
| `fiscal-notabig.postman_environment.json` | variáveis (segredos vêm **vazios** e marcados como *secret*) |
| gerado por script | os dois arquivos são gerados; edite no Postman e reexporte se precisar |

## Como usar

1. **Postman → Import**: importe os dois arquivos `.json`.
2. Escolha o ambiente **Fiscal NotaBig · Render** (canto superior direito).
3. Preencha **só no Postman** (aba Environments, coluna *Current value*, que não é sincronizada):
   `email_admin`, `senha_admin`, `cnpj` (o de teste real), `numero`/`serie` livres na SEFAZ de teste.
   Para o envio de certificado (3.4): `cnpj_novo`, `certificado_base64`, `senha_pfx`.
4. Em `base_legado` e `base_api`, coloque as URLs **do Render** (sem barra no fim). Se rodar local: `http://localhost:3001` e `http://localhost:3002`.
5. Rode a pasta **0 · Preparação** (o login grava o `token` sozinho).
6. Rode as demais pastas **em ordem** (botão *Run*). Na pasta 6, repita a 6.1 até `AUTORIZADA`.

## Dados do emitente (nunca no repositório)

O corpo da nota usa as variáveis `emitente_razao_social`, `emitente_ie`, `emitente_regime`, `emitente_logradouro`,
`emitente_numero`, `emitente_bairro`, `emitente_cidade`, `emitente_uf` e `emitente_cep` (mais o `cnpj`).
Preencha **só no Postman**. O endereço usa `cidade` (não `municipio`) e `data_emissao` usa `{{$isoTimestamp}}` (agora).
O corpo segue o OpenAPI oficial da NotaBig (exemplo `PedidoNotaHomologacaoMei`): item com `ncm` (não `codigo_ncm`),
CSOSN `102` e PIS/COFINS CST `49` zerado (regime 4/MEI), `ref` com prefixo `andre-` e **sem** `data_emissao` (é do NotaBig).
Se o emitente for de outro regime (CRT 2 ou 3 usam CST, e o 3 exige IBS/CBS), ajuste o item.
Rode a **4.1 (conferir)** primeiro: o erro 422 da NotaBig diz o que falta.

## O que cada requisição confere

- Status HTTP e `erro.codigo` esperados (aba *Test Results*).
- Em **todas** as chamadas à API nova: cabeçalho `X-Request-Id`, formato de erro `{codigo, mensagem, detalhes}`,
  nenhuma chave `snake_case` em `data` e nenhum `nbk_` na resposta.

## Avisos

- **Só homologação.** A 5.5 envia `ambiente: 1` apenas para provar que a API **recusa**.
- **Nunca** crie requisição `DELETE /certificados` para o CNPJ de teste.
- **1.3** (token de não admin) deve **falhar** hoje: pendência DV-35.
- **3.4** só funciona depois de N3 (`certificados:gerir`) e N10 (`.pfx` novo).
- Os campos de `items` e `formas_pagamento` nos corpos são um **exemplo**: ajuste ao OpenAPI da NotaBig.
- Não salve tokens, senhas nem `.pfx` em arquivos do repositório; não exporte o ambiente com *Current value* preenchido.

## Se o login (0.1) falhar

Abra o **Console do Postman** (menu *View → Show Postman Console*) e veja a linha `Login: status ...`.

| Status / sintoma | Causa provável | O que fazer |
|------------------|----------------|-------------|
| `ECONNREFUSED` / `localhost` no log | `base_legado` ainda é o padrão | colocar a URL do Render do **legado** |
| 502 / 503 / 504 ou HTML | Render dormindo ou ainda subindo | esperar ~1 min e rodar de novo |
| 401 `Credenciais inválidas.` | e-mail/senha errados | conferir `email_admin` e `senha_admin` |
| 404 | URL do serviço errado (ex.: apontou para o sistema novo) | o login é do **legado**, `POST /auth/login` |
| 200 mas sem `token` | resposta diferente do esperado | mande o início da resposta (sem senha) |

**Plano B:** faça o login por fora e cole o token na variável `token` do ambiente (pule a 0.1):

```bash
curl -s -X POST https://SEU-LEGADO.onrender.com/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"SEU_EMAIL_DE_ADMIN","senha":"SUA_SENHA"}'
```

> O token vale **8 horas**. E o sistema novo só aceita esse token se o `JWT_SECRET` dele no Render for **igual** ao do legado.
