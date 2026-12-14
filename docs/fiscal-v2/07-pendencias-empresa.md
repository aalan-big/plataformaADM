# Fiscal v2 · 07. Pendências do cadastro de empresa (NotaBig)

> **SUPERADO em 2026-12-12.** O OpenAPI atualizado da NotaBig **não tem rota de empresa** (nem token da loja, nem CSC): os dados do emitente vão em cada nota e o certificado é enviado por CNPJ (`POST /certificados`). Este documento fica como histórico. O plano vigente é o [`09-plano-primeira-entrega-notabig.md`](./09-plano-primeira-entrega-notabig.md) (Anexo A).

| Campo | Valor |
|-------|-------|
| Tipo | Registro de pendências. **Nenhum código foi criado** |
| Data | 2026-12-11 |
| Origem | Análise do OpenAPI de exemplo (`docs/notabig-openapi.exemplo.yaml`, seção Empresas) contra o legado (`fiscal-onboarding.service.ts`, `focus-empresa.mapper.ts`, `fiscal-saude.service.ts`) |
| Regra | A **spec do cadastro de empresa só é escrita depois** que a coluna "Situação" das seções 1 e 2 estiver sem item `ABERTA` (ou com a decisão de seguir sem a resposta registrada) |

**Convenção:** `V21` a `V24` estão em `04-empresa.md` §7. Aqui entram `V25` a `V30`. As perguntas para a NotaBig estão em `05-perguntas-para-notabig.md` (P22 a P29).

---

## 0. Status: STANDBY e dependência registrada (2026-12-11)

**O planejamento do cadastro de empresa está em standby** até a equipe da NotaBig responder. Nenhuma spec foi escrita.

**Decisão do usuário:** a NotaBig é a responsável por validar o certificado (arquivo, senha, validade e CNPJ contra a empresa que está sendo cadastrada). A plataforma **confia** nessa validação e **não** lê o `.pfx` localmente (sem `node-forge`, sem leitor de certificado). A D4 está fechada nesse sentido.

**Dependência registrada:** o desenho só funciona se a **resposta do cadastro** (criação da empresa e envio do certificado) trouxer, no mínimo:

| # | Exigência da NotaBig | Pergunta | Situação |
|---|----------------------|----------|----------|
| R1 | **Validade do certificado** (data) na resposta | P6 | ABERTA |
| R2 | Validação do certificado pela NotaBig (senha, arquivo, validade, CNPJ da empresa), com `codigo` estável e `detalhes` no erro | P27 | ABERTA |
| R3 | **Token da loja** entregue de forma automática, informando em qual resposta ele vem | P4 | ABERTA |
| R4 | Rotas por id (`GET` e `PUT /v1/empresas/{id}`) aceitam o token de parceiro | P22 | ABERTA |
| R5 | O certificado fica guardado na NotaBig e a emissão usa só o token. Efeito da troca ou do vencimento do certificado sobre o token é conhecido | P28 | ABERTA |
| R6 | O token pode ser **consultado de novo ou rotacionado** (ou aparece uma única vez?) | P29 | ABERTA |

**Sem R1 e R3, a ativação de emissão não fecha:** a plataforma não teria a validade para avisar o cliente nem o token para emitir. **Plano B (não construído):** leitor local do `.pfx` com `node-forge@1.4.4` (testado no scratchpad em 2026-12-11 com os formatos antigo e novo de PKCS#12; **não** testado com certificado A1 real).

**Impacto na emissão de notas:** o token da loja é a credencial de toda emissão (ver `02-planejamento-nfe-mvp.md`). Enquanto R3 e R6 estiverem abertas, o adaptador de emissão da NotaBig não pode ser concluído.

---

## 1. Pendências para a NotaBig

| # | Divergência | Impacto | Pergunta | Situação |
|---|-------------|---------|----------|----------|
| V25 | `GET` e `PUT /v1/empresas/{id}` exigem o token da **loja** (herdam a segurança global), mas ele só existe depois do cadastro e a resposta da empresa não o traz (V23) | Sem isso não dá nem para enviar o certificado | P22 | ABERTA |
| V26 | `PUT` parece substituir tudo (5 campos obrigatórios em `Empresa`). Hoje enviamos só o certificado ou só o CSC. Não está dito se campo omitido apaga o que já existe | Reenviar tudo a cada mudança, ou apagar o certificado sem querer | P23 | ABERTA |
| V27 | Faltam no exemplo: IE opcional (MEI e serviço), regime `4` (MEI), `complemento`, `email`, `telefone`, login e senha da prefeitura. `codigo_municipio` é obrigatório? | MEI e NFS-e municipal não cadastram. Se o IBGE for obrigatório, o cadastro depende da consulta de município (fase 4) | P24 | ABERTA |
| V28 | `POST` de CNPJ que já existe: o exemplo só documenta `201` e `422` | Corrida entre dois cadastros simultâneos | P25 | ABERTA |
| V29 | Há dois servidores (produção e homologação) **e** o campo `ambiente` na empresa | Não se sabe em qual servidor o cadastro mora, nem se são dois registros | P26 | ABERTA |
| V30 | O certificado vai no `POST` ou só no `PUT`? Quais códigos para senha errada, CNPJ diferente, vencido e arquivo inválido? | Define se o cadastro é 1 ou 2 chamadas e se a mensagem ao cliente fica clara | P27 | ABERTA |
| V23 (reforço) | O token da loja não vem na resposta. Como ele é criado, entregue, renovado e revogado? O certificado fica guardado na NotaBig, de modo que a emissão use só o token? | É o que evita reenviar o certificado a cada nota (ver seção 3) | P4 e P28 | ABERTA |

---

## 2. Decisões suas (com recomendação)

| # | Decisão | Recomendação | Situação |
|---|---------|--------------|----------|
| D1 | "Token de segurança" do critério 4 é o CSC, o token da loja, ou os dois? | Os dois. CSC visível e simples na tela. Token da loja guardado sozinho pela plataforma, sem o cliente mexer | ABERTA |
| D2 | Escopo: o `06` põe CSC na fase 2 e rota NFS-e na fase 4 | CSC entra nesta spec. Rota NFS-e entra só como campo opcional da porta, sem caso de uso | ABERTA |
| D3 | Quem cria a empresa | Lojista pelo ERP (`/erp/fiscal/ativacao`, sem mudar) e admin pelo painel, com os mesmos casos de uso | ABERTA |
| D4 | Validar o certificado localmente antes de enviar (senha, validade, CNPJ do titular) | **Fechada (2026-12-11): não.** A NotaBig valida e devolve a validade (ver seção 0). Plano B: leitor local | FECHADA |
| D5 | Upload no painel: multipart ou base64 em JSON | Base64 em JSON, como o ERP (teto de 200 KB) | ABERTA |
| D6 | Migração: a Focus não devolve o certificado, então toda loja ativa reenvia | **Pergunta ao time do ERP:** o ERP guarda o `.pfx` e a senha para reenviar sozinho? | ABERTA |
| D7 | Enquanto a V24 não for respondida | Um ambiente por empresa. Trocar derruba o marcador do CSC (regra atual), com teste | ABERTA |

---

## 3. Como o token de emissão funciona (legado) e o que falta saber na NotaBig

**Hoje, com a Focus (verificado no código):**

1. O certificado A1 é enviado **uma vez** para o cadastro da empresa (`PUT /v2/empresas/{id}`, token de parceiro). A Focus passa a guardá-lo.
2. A resposta traz `token_producao` e `token_homologacao`. A plataforma grava os dois **cifrados** (AES-256-GCM, `FISCAL_TOKENS_KEY`).
3. Cada nota é emitida só com o **token da empresa** (`tokenDeEmissao`, em `fiscal-comum.ts`). O certificado e a senha **não viajam** na emissão.
4. O certificado só é enviado de novo quando vence ou é trocado.

**Na NotaBig (exemplo de OpenAPI):** o desenho de "enviar uma vez e emitir só com token" é compatível (`certificado` é só de escrita), mas o exemplo **não diz** como o token da loja nasce nem se o certificado fica guardado do lado deles. Isso é V23, V25 e P28. Sem essa resposta, o desenho do token fica em aberto.

---

## 4. Ajustes que vão para o `06-estrutura-consolidada.md` (§3.1)

- [ ] A porta `provedor-de-empresa.ts` ganha `consultarPorId` (4 métodos: buscar por CNPJ, criar, consultar por id, atualizar).
- [x] `ler-validade-pfx.ts` **sai da árvore** (D4 fechada): a validade vem da resposta da NotaBig. Em troca, `habilitacao.ts` ganha a pendência `TOKEN_DE_EMISSAO_AUSENTE`.
- [ ] A ficha (`empresa_fiscal_config`) precisa de colunas novas: id da NotaBig, token da loja cifrado, resultado e data da verificação. Exige migração (skill `migration`).
- [ ] `cadastrar-csc.ts` passa para o MVP se a D2 for aprovada.
- [ ] Reaproveitar do legado o mapper de campos faltantes (`camposFaltandoParaCriar`) com rótulos de tela.

---

## 5. Pré-requisitos para escrever a spec

- [ ] V25 a V30 enviadas à NotaBig (texto em `05`), ou decisão de seguir com a suposição registrada.
- [ ] D1 a D7 respondidas.
- [x] D4 fechada: sem `node-forge` (a NotaBig valida o certificado).
- [ ] R1 a R6 confirmadas pela NotaBig (seção 0).
- [ ] D6 respondida pelo time do ERP.
