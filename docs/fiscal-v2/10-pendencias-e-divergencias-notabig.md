# Fiscal v2 · 10. Pendências e divergências da integração com a NotaBig

| Campo | Valor |
|-------|-------|
| Tipo | Registro de pendências, divergências e perguntas. **Nenhum código foi criado** |
| Data | 2026-12-12 |
| Origem | Separado do [`09-plano-primeira-entrega-notabig.md`](./09-plano-primeira-entrega-notabig.md) em 2026-12-12, a pedido: **o plano trata só das rotas**; as pendências **serão resolvidas em outra ocasião** |
| Fonte | OpenAPI da NotaBig recebido em 2026-12-12 |
| Regra | O `09` usa, onde falta decisão, **a recomendação da seção 5 deste documento**. Resolver um item aqui pode exigir ajuste pontual no `09` |

---

## 1. Divergências em relação aos documentos anteriores

### 1.1 Constatações principais

1. **Não existe cadastro de empresa na NotaBig.** O OpenAPI diz: "não existe cadastro de empresa (`/empresas`) nem token por loja". Os dados do emitente vão **em cada nota**. Por isso o cadastro de empresa (documento `07`, standby) **deixa de existir**: as pendências V21 a V30 e R1 a R6 ficam superadas (seção 1.2).
2. **Só há um token, o da plataforma**, com permissões por rota, que **vence em até 90 dias**. A rotação precisa ser planejada (seção 1.3 do `09`).
3. **O certificado A1 é enviado uma vez por CNPJ** (`POST /certificados`) e fica no cofre da NotaBig. É a substituição direta do "token da loja".
4. **A numeração passa a ser nossa:** `numero` e `serie` são obrigatórios em toda nota. No legado, a numeração parece ficar com a Focus (**a confirmar** no corpo que o ERP envia hoje). Isso é novo e grande (seção 3 deste documento).
5. **A produção só responde de dentro da VPS da NotaBig** (`127.0.0.1:8081`). Fora dela, 404.
6. **O acesso de teste vale só até 19/12/2026.** Hoje é dia 12: restam 7 dias para exercitar tudo em homologação, ou pedimos renovação.
7. **NFS-e não existe neste contrato** (só modelos 55 e 65). O plano antigo da fase 4 fica sem provedor (seção 5, U6).
8. O PDF enviado ao time da NotaBig sobre **cadastro de empresa está obsoleto**. Não envie (se já enviou, avise que foi superado). Ver seção 4.

### 1.2 O que o OpenAPI novo responde ou torna obsoleto

| Item anterior | Situação agora |
|---------------|----------------|
| V21 a V30, R1 a R6, P3, P4, P5, P6, P17, P22 a P29 (cadastro de empresa, token da loja, habilitação, CSC, ambiente por empresa) | **Obsoletos.** Não há `/empresas`, nem token da loja, nem CSC. O certificado é por CNPJ e o ambiente vai em cada pedido |
| R1 validade do certificado | **Respondida:** `valido_ate` e `vence_em_dias` em `GET /certificados/{cnpj}` e na resposta do `POST` |
| R2 NotaBig valida o certificado | **Respondida em parte:** valida no `POST` (422), mas **só com texto**, sem código estável (N1) |
| R5 certificado guardado e emissão só com token | **Respondida:** cofre por CNPJ; a emissão usa o token da plataforma |
| R6 consultar ou rotacionar token | **Mudou:** token único da plataforma, 90 dias, troca com 24 h de sobreposição. **Não há rota** de rotação no OpenAPI (N2) |
| D1, D2, D3, D5, D6, D7 do `07` | **Obsoletas** (eram do cadastro de empresa). D4 continua: sem leitor local de `.pfx` |
| P1 contrato oficial | **Em grande parte respondida.** O corpo aceita campos extras: pedir a lista completa de campos de item e totais (N8) |
| P2 e V11 protocolo | **Respondidas:** `protocolo` na `Nota` (nulo enquanto `processando`) |
| P7, P8, P9 e V8, V13 (inutilização) | **Respondidas:** sem `Idempotency-Key`, `ano` opcional (padrão: o atual), `cnpj` no corpo |
| P10 carta de correção | **Respondida:** síncrona (200) |
| P11 emissão 200 e 202 | **Respondida:** 200 autorizada (inclui `ja_existia`), 202 `processando` |
| P12 URLs de XML e PDF | **Mudou:** não há URLs. Há rotas de download (seção 6 do `09`) |
| P13 e V5 `denegado` | **Respondida:** `denegada` existe |
| P14 autenticação | **Respondida:** Bearer único da plataforma |
| P15 e P21 (NFS-e) | **Sem objeto:** NFS-e fora do contrato |
| P16 QR Code | **Respondida:** `qrcode` e `url_consulta` na NFC-e (v3, sem CSC) |
| P18 tempos | **Em parte:** 202 quando a Sefaz não responde a tempo, consulta a cada minuto, 217 vira `rejeitada` em 5 min. **Falta** o tempo máximo da chamada síncrona (N6) |
| P19 códigos de erro | **Respondida de forma diferente:** não há códigos próprios. Há `message`, `errors`, `camada`, `codigo_sefaz` (N1) |
| P20 homologação | **Respondida:** URL, chave, token e prefixo de `ref`, **até 19/12/2026** |
| P30 `ref` depois de 422 | **Respondida:** rejeitada pode ser reenviada com a mesma `ref` e o mesmo número |
| P31 `ref` em processamento | **Quase:** devolve a mesma nota com `ja_existia`; concorrente recebe 409. Falta o status HTTP ao repetir em `processando` (N5) |
| V1, V2 (ADRs de fase e de troca de provedor) | Continuam a escrever |

---

---

## 2. Mudanças de árvore em relação ao `06` e ao `08`

| Arquivo ou ideia | Situação | Motivo |
|------------------|----------|--------|
| `empresa/*` (cadastrar, consultar, atualizar, verificar habilitação, CSC, rota NFS-e), `provedor-de-empresa.ts`, `empresa-notabig.ts`, `mapper-empresa.ts`, `empresa.controller.ts`, `empresa-fiscal-prisma.ts`, `empresa-em-memoria.ts`, `verificar-empresas.ts`, `ativar-emissao.ts` | **Removidos** | Não existe `/empresas` na NotaBig. A "ficha" de empresa deixa de ser necessária (o emitente vai em cada nota) |
| `cifra-de-tokens.ts` e o token da loja cifrado | **Removidos** | Só há o token da plataforma, em variável de ambiente |
| `mapper-nfe.ts` e `mapper-status.ts` | **Removidos desta fase** | O corpo e as situações da NotaBig são repassados como estão. A tradução para o ERP nasce na ponte `legado-erp` |
| `habilitacao.ts` | **Adiado** | Depende de decisão sobre o que "habilitar" significa sem cadastro (seção 6 do `09`) |
| `controle-de-consumo`, `historico-de-emissoes`, `idempotencia-fiscal`, `direitos-da-licenca`, `diario` (portas) e os adaptadores de `infra/legado/` | **Adiados** | Cota, franquia, `emissao_log` e licença entram com a ponte do ERP (seção 6). Em teste administrativo não há licença |
| `inutilizacao.ts`, `duplicidade.ts`, `emitente.ts` (domínio) | **Adiados** | Inutilização é da seção 6 do `09`. A duplicidade por hash de venda e o CNPJ da ficha dependem da ponte |
| `tarefas/conferir-pendentes.ts` e `agendador/` | **Adiados** | Nesta fase quem fecha `processando` é a consulta (F4) |

---

## 3. Numeração de notas (`numero` e `serie`)

`numero` e `serie` são **obrigatórios** e a NotaBig **recusa número repetido**. No legado, a numeração parece ficar com a Focus (a confirmar). Agora alguém precisa de um contador por (`cnpj`, `ambiente`, `modelo`, `serie`), atômico, e de uma regra para buracos (número reservado e nota não emitida pede **inutilização**).

- **Nesta fase:** quem chama informa `numero` e `serie` (como no OpenAPI). É suficiente para os testes.
- **Antes de ligar o ERP:** decidir **quem aloca**: o ERP ou a plataforma (tabela de numeração no schema `fiscal`, com bloqueio de linha). Recomendação provisória: a plataforma, porque o ERP pode estar offline ou duplicado. Decisão U2 (Anexo B).

---

## 4. Perguntas para a NotaBig

| # | Pergunta | Por que importa | Bloqueia |
|---|----------|-----------------|:--------:|
| N1 | **Códigos de erro estáveis.** O `POST /certificados` junta 7 causas de 422 sob uma frase (senha errada, não é `.pfx`, outro CNPJ, vencido, ainda não vale, já cadastrado, arquivo grande). Podem acrescentar um campo `codigo`? Idem para "número já usado", "sem certificado" e "produção não liberada" | Sem código, mostramos o texto cru e não distinguimos "já cadastrado" de "senha errada" depois de um timeout | Não |
| N2 | **Rotação do token de 90 dias.** Como gerar o novo token (rota, painel ou pedido ao suporte)? Há aviso antes de vencer? | Token vencido derruba **toda** a emissão | Antes de produção |
| N3 | **Permissões do token.** O exemplo de `GET /eu` mostra só `nfe:emitir` e `nfe:consultar`. Podem liberar `certificados:gerir` (e, depois, `nfe:cancelar`, `nfe:corrigir`, `nfe:inutilizar`) para o token de teste? | A F1 não funciona sem ela | **Sim (F1)** |
| N4 | **Produção só de dentro da VPS.** A plataforma (`api-nova`) roda na mesma VPS? Se não, qual o caminho oficial até a produção? | Define como ligar a produção | Antes de produção |
| N5 | Repetir a mesma `ref` com a nota em `processando`: responde 200 ou 202? | Define o status que repassamos | Não |
| N6 | Tempo máximo de uma chamada síncrona de `POST /nfe` (até virar 202) e timeout recomendado ao cliente | Define `NOTABIG_TIMEOUT_MS` | Não |
| N7 | Há como **reservar** o próximo número por (CNPJ, série), ou a numeração é toda nossa? | Seção 3 deste documento | Antes do ERP |
| N8 | Lista completa dos campos aceitos em `items`, `destinatario`, `transportador`, `totais` e `notas_referenciadas` (hoje `additionalProperties: true`) | Testes de contrato com o corpo real do ERP | Não |
| N9 | `GET /certificados/{cnpj}` com certificado vencido: 200 (com `vence_em_dias` negativo) ou 404? Os "50 KB" valem para o arquivo ou para o base64? | Mensagens e limite de corpo | Não |
| N10 | Renovar o acesso de teste (vale até **19/12/2026**) e informar o `.pfx` e o CNPJ de teste para **exercitar o `POST /certificados`** (o certificado do CNPJ de teste já está no cofre e o mesmo arquivo não entra de novo) | Sem isso só dá para testar o `GET` | **Sim (F1)** |

---

## 5. Decisões suas (o `09` assume as recomendações)

| # | Decisão | Recomendação |
|---|---------|--------------|
| U1 | Quem chama nesta fase? | Só o painel admin (`RotaDoAdmin`), com `ambiente 2` forçado. As rotas do ERP (`/v2/erp/fiscal/...`, com licença e CNPJ) vêm no plano da ponte |
| U2 | Quem aloca `numero` e `serie`? | A plataforma (contador atômico no schema `fiscal`). Decidir antes de ligar o ERP |
| U3 | Em que VPS roda a plataforma em relação à NotaBig? (N4) | Confirmar. Define o plano de produção |
| U4 | Incluir o diagnóstico F0? | Sim. É pouco código e resolve o 404 enganoso e o vencimento de 90 dias |
| U5 | `registro` na resposta controlado por `FISCAL_ANEXAR_REGISTRO`? | Sim (some sem mudar código) |
| U6 | **NFS-e:** o contrato da NotaBig só cobre 55 e 65. A NFS-e continua na Focus? Há previsão na NotaBig? | Decisão de negócio. Afeta o ADR de troca de provedor (V2) e a regra do MEI (que hoje emite NFS-e) |
| U7 | Limite do `aviso` de vencimento do certificado | 30 dias |
| U8 | Guardar o OpenAPI novo em `docs/`? | **Não copiei o arquivo.** Ele traz a razão social e o CNPJ de uma pessoa (emitente de teste). Se quiser versioná-lo, troque por dados fictícios antes |
| U9 | O PDF de cadastro de empresa (`notabig-cadastro-de-empresa-pendencias.pdf`) | Substituir por um novo, com as perguntas N1 a N10 (posso gerar). Não enviar o antigo |

**Ajustes de 2026-12-12:** a **U4** foi decidida: entra a rota `GET /v2/fiscal/eu` (retorna todas as permissões do token), **sem** `/saude` e **sem** a "lista de problemas traduzidos" que o diagnóstico previa. O **conferir certificado** é a rota `GET /v2/fiscal/certificados/{cnpj}` (seção 3 do `09`).

---

## 6. Prazos

| Data | O quê |
|------|-------|
| **2026-12-19** | Fim do acesso de teste da NotaBig. Specs A a D e os testes reais contra homologação só cabem se aprovadas logo, ou se N10 renovar o prazo |
