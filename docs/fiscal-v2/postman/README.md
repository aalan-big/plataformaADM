# Postman · Fiscal NotaBig

Coleção e ambiente para testar as 6 rotas `/v2/fiscal/*` (roteiro em `../11-roteiro-de-testes-fiscal.md`).

| Arquivo | O que é |
|---------|---------|
| `fiscal-notabig.postman_collection.json` | 37 requisições em 7 pastas, cada uma com testes automáticos |
| `fiscal-notabig.postman_environment.json` | variáveis (segredos vêm **vazios** e marcados como *secret*) |
| gerado por script | os dois arquivos são gerados; edite no Postman e reexporte se precisar |

## Como usar

1. **Postman → Import**: importe os dois arquivos `.json`.
2. Escolha o ambiente **Fiscal NotaBig · local** (canto superior direito).
3. Preencha **só no Postman** (aba Environments, coluna *Current value*, que não é sincronizada):
   `email_admin`, `senha_admin`, `cnpj` (o de teste real), `numero`/`serie` livres na SEFAZ de teste.
   Para o envio de certificado (3.4): `cnpj_novo`, `certificado_base64`, `senha_pfx`.
4. Suba a API legada (`npm run dev:server`, porta 3001) e a nova (`npm run dev:api`, porta 3002).
5. Rode a pasta **0 · Preparação** (o login grava o `token` sozinho).
6. Rode as demais pastas **em ordem** (botão *Run*). Na pasta 6, repita a 6.1 até `AUTORIZADA`.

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
