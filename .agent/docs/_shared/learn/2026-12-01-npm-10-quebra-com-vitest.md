# O npm 10.9.9 quebra ao instalar o Vitest; instale com o npm 11

- **Data:** 2026-12-01
- **Módulo:** _shared
- **Spec relacionada:** PLAT-01
- **Tipo:** ambiente

## Contexto

Ao criar o `apps/api`, `npm install` falhava com `Cannot read properties of null (reading 'edgesOut')`, até numa pasta vazia com só `vitest`. O `vite` declara dependências "par" opcionais (*peer dependencies*: pacotes que ele espera que você instale) que apontam de volta para o `vitest`, e o npm 10.9.9 se perde nesse ciclo.

## Aprendizado

- O npm 11 (`npx -y npm@11.21.2 install`) resolve e grava o `package-lock.json` normalmente.
- O `npm ci` do npm 10 instala sem erro a partir desse lockfile: CI e VPS não precisam do npm 11.
- O `package-lock.json` vindo do Windows não tinha os binários do `@swc/core` para Linux. Para regenerar, apague do lockfile só as entradas `node_modules/@swc/core*` e reinstale com o npm 11.

## Como aplicar

Para **acrescentar ou mudar** dependência, use o npm 11. Depois, compare as versões do lockfile antes e depois: dependência nova não pode mudar a versão de pacote que o legado usa sem avisar o usuário.
