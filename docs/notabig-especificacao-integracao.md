# NotaBig: especificação para a integração fiscal

| Campo | Valor |
|-------|-------|
| Versão | Rascunho 1 (para discussão) |
| Data | 2026-12-09 |
| Para | Equipe de desenvolvimento da NotaBig |
| De | Equipe da plataforma StartBIG |
| Anexo | `notabig-openapi.exemplo.yaml` (exemplo de contrato, base para a discussão) |

---

## 1. Contexto

O ERP StartBIG e o painel administrativo da plataforma vão passar a emitir, consultar e cancelar documentos fiscais pela NotaBig. Hoje esse papel é feito pela Focus NFe. A NotaBig precisa cobrir tudo o que é usado hoje, para que a troca não exija mudança nas regras fiscais do nosso lado.

**Dentro do escopo da NotaBig:** emissão, consulta, cancelamento, inutilização, carta de correção, NFS-e (nacional e municipal), consulta de municípios e cadastro de empresa emitente.

**Fora do escopo da NotaBig:** franquia de notas, consumo, cobrança, licença do cliente e fechamento de excedentes. Esses itens ficam na plataforma StartBIG e não precisam de endpoint na NotaBig.

---

## 2. Serviços exigidos

Todos são obrigatórios para a integração completa. Os IDs (REQ-xx) são para referência nas conversas e nos testes.

| ID | Serviço | Resumo |
|----|---------|--------|
| REQ-01 | Emissão de NF-e | Recebe a nota, valida e envia para autorização |
| REQ-02 | Emissão de NFC-e | Igual à NF-e, com CSC |
| REQ-03 | Consulta de nota | Estado atual da nota pela referência, com links de XML e PDF quando pedidos |
| REQ-04 | Cancelamento de NF-e e NFC-e | Cancela nota autorizada, com justificativa |
| REQ-05 | Carta de correção (só NF-e) | Envia correção de dados que não alteram o valor da nota |
| REQ-06 | Inutilização de numeração | Inutiliza uma faixa de números de NF-e ou NFC-e |
| REQ-07 | NFS-e nacional | Emissão, consulta e cancelamento pelo padrão nacional |
| REQ-08 | NFS-e municipal | Emissão, consulta e cancelamento pela rota da prefeitura |
| REQ-09 | Consulta de município | Busca por código IBGE ou por nome e UF, com as exigências e a rota de NFS-e |
| REQ-10 | Cadastro de empresa emitente | Criar, consultar (por CNPJ e por id) e atualizar |
| REQ-11 | Certificado digital A1 | Receber e guardar o certificado e a senha |
| REQ-12 | CSC para NFC-e | Receber e guardar o id e o código do CSC |
| REQ-13 | Rota de NFS-e da empresa | Gravar se a empresa emite pela rota nacional ou municipal |
| REQ-14 | Consulta de habilitação | Dizer, por tipo de nota, se a empresa está pronta para emitir |
| REQ-15 | Arquivos da nota | Links completos para baixar XML e PDF (DANFE ou PDF da NFS-e) |

---

## 3. Requisitos por serviço

### REQ-01 e REQ-02: emissão de NF-e e NFC-e

- A emissão recebe os dados da nota (natureza da operação, emitente, destinatário, itens, impostos, pagamentos) e uma **referência** criada pelo chamador.
- A resposta inicial é imediata, com estado `processando_autorizacao`. O resultado final sai na consulta (REQ-03).
- **Idempotência:** se a referência já existir, a NotaBig devolve a nota existente, com status HTTP 200, e **não** emite outra. Vale para NF-e, NFC-e e NFS-e.
- A referência tem no máximo 60 caracteres e é única por tipo de documento.
- A emissão só é aceita para empresa habilitada (REQ-14). Caso contrário, erro com código próprio.
- A NFC-e exige CSC cadastrado (REQ-12).

### REQ-03: consulta de nota

- Consulta pela referência.
- Estados que o ERP entende: `processando_autorizacao`, `autorizado`, `erro_autorizacao`, `cancelado`. Quando houver inutilização, `inutilizado` (ver seção 5).
- Quando o chamador pede os detalhes completos, a resposta traz também o código e a mensagem devolvidos pela SEFAZ.
- Quando a nota está autorizada, os links de XML e PDF são obrigatórios nessa resposta (REQ-15).

### REQ-04: cancelamento

- Entrada: justificativa com 15 a 255 caracteres.
- Só cancela nota em estado `autorizado`.
- Fora do prazo fiscal, a resposta é erro de regra de negócio (código próprio), e não erro técnico.

### REQ-05: carta de correção

- Só para NF-e. Para NFC-e, a rota não deve existir.
- Entrada: texto com 15 a 1000 caracteres.
- Assíncrona, como a emissão.

### REQ-06: inutilização

- A inutilização não tem referência. Ela é identificada pela faixa: CNPJ, série, número inicial e número final.
- Precisa de proteção contra envio duplicado. Ver decisão D2 na seção 6.
- Rotas separadas para NF-e e NFC-e.

### REQ-07 e REQ-08: NFS-e nacional e municipal

- Cada empresa tem uma rota gravada (REQ-13). O chamador escolhe a rota pelo cadastro da empresa, e não por nota.
- Emissão, consulta e cancelamento seguem a mesma forma nas duas rotas.
- Os campos exigidos variam por município (código de tributação, alíquota, tomador). A consulta de município (REQ-09) informa o que é exigido.
- Cancelamento: ver decisão D4 na seção 6.

### REQ-09: consulta de município

- Por código IBGE: devolve município, rota de NFS-e e exigências.
- Por nome e UF: usado quando o emitente não tem código IBGE.
- A plataforma guarda o resultado por um dia. A NotaBig não precisa implementar cache, mas precisa devolver dados atualizados quando consultada.

### REQ-10: cadastro de empresa

- Criar: CNPJ, razão social, inscrição estadual e municipal, regime tributário, endereço, ambiente.
- Consultar: por CNPJ (busca, pode devolver lista vazia) e por id (dados completos).
- Atualizar: dados da empresa, certificado, CSC e rota de NFS-e.
- Certificado e CSC são **somente de escrita**: nunca devolvidos em respostas.

### REQ-11, REQ-12 e REQ-13

- **Certificado A1:** recebido em base64, com senha. A resposta deve trazer a data de validade, para a plataforma avisar o cliente antes do vencimento.
- **CSC:** id e código.
- **Rota de NFS-e:** `nacional`, `municipal` ou vazio. Trocar a rota não altera notas já emitidas.

### REQ-14: habilitação

- Para cada tipo (NF-e, NFC-e, NFS-e), dizer se a empresa está pronta, e, quando não estiver, qual pendência impede a emissão.
- A plataforma pode guardar o resultado e consultá-lo de novo quando precisar.

### REQ-15: arquivos da nota

- Links completos (URL absoluta), não caminhos relativos. O cliente não deve depender do domínio da NotaBig para montar o link.
- Disponíveis quando a nota está autorizada ou cancelada.

---

## 4. Requisitos transversais

| Tema | Requisito |
|------|-----------|
| Autenticação | Dois tipos de credencial: um token por loja (emissão e consultas) e um token de parceiro (só cadastro de empresa). Ver D1. |
| Ambiente | Cada empresa tem `ambiente`: `1` = produção, `2` = homologação. Ver D3. |
| Erros | Formato único: `codigo` (estável, para o sistema decidir), `mensagem` (em português, para quem opera) e `detalhes` (lista por campo, quando for erro de validação). |
| Estados | Os mesmos quatro estados da Focus, com o mesmo significado (ver REQ-03). |
| Formato | JSON em UTF-8. Datas em ISO 8601. |
| Versionamento | Caminhos com versão (`/v1/...`). Mudança que quebre o contrato sai em nova versão. |
| Disponibilidade e prazos | A definir com a equipe da NotaBig: tempo máximo de resposta síncrona e tempo típico de autorização. |

---

## 5. Estados da nota

```
processando_autorizacao ──► autorizado ──► cancelado
          │
          └──────────────► erro_autorizacao
```

- `erro_autorizacao` é estado final para aquela tentativa. Corrigir a nota e enviar de novo exige nova referência.
- `inutilizado` é usado só para faixas inutilizadas.
- A transição exata de `autorizado` para `cancelado` e os casos de erro na SEFAZ devem ser confirmados pela NotaBig.

---

## 6. Decisões que pedimos para a NotaBig

Para cada decisão, deixamos as opções e a nossa recomendação. Podemos ajustar se a NotaBig tiver uma razão técnica para outra opção.

### D1. Forma de autenticação

| Opção | Prós | Contras |
|-------|------|---------|
| (a) Basic Auth, com o token como usuário | Igual ao que o ERP já usa | Padrão mais fraco e menos comum |
| (b) Bearer com token por loja e token de parceiro | Padrão atual, separa as permissões | Muda o cliente do ERP e do painel |
| (c) Bearer, mas um só token por conta | Mais simples de configurar | Não separa a permissão de cadastro |

**Recomendação:** (b). Precisamos da resposta antes da homologação.

### D2. Proteção contra inutilização repetida

| Opção | Prós | Contras |
|-------|------|---------|
| (a) Cabeçalho `Idempotency-Key`, enviado pelo chamador | Padrão e simples | O chamador precisa gerar a chave certa |
| (b) Chave derivada da faixa (CNPJ, série e números) | Não depende do chamador | Impede uma nova inutilização legítima da mesma faixa |
| (c) Consultar antes de inutilizar | Evita o envio repetido | Duas chamadas, e a resposta pode vir fora de ordem |

**Recomendação:** (a), com (b) como regra de reserva quando a chave não vier.

### D3. Valores de ambiente

| Opção | Prós | Contras |
|-------|------|---------|
| (a) `1` = produção, `2` = homologação | Explícito e fácil de ler | Precisa de migração do valor atual |
| (b) Texto: `producao` e `homologacao` | Autoexplicativo | Mais um formato para tratar |
| (c) Um endereço por ambiente, sem campo | Sem campo para errar | Mais configuração por empresa |

**Recomendação:** (a). Precisamos da confirmação dos valores usados hoje.

### D4. Cancelamento de NFS-e

| Opção | Prós | Contras |
|-------|------|---------|
| (a) `DELETE` no caminho da nota | Igual ao que o ERP já chama | Não leva justificativa no corpo |
| (b) `POST` com justificativa, no mesmo padrão da NF-e | Uniforme e com justificativa | Muda a chamada do ERP |
| (c) Os dois | Compatível e uniforme | Duas formas para manter |

**Recomendação:** (b), com (a) mantido durante a transição.

### D5. Aviso do resultado (opcional nesta fase)

| Opção | Prós | Contras |
|-------|------|---------|
| (a) Só consulta, como hoje | Nada novo para o ERP | Atraso e carga de consultas |
| (b) Webhook da NotaBig para a plataforma | Resultado chega na hora | Mais um serviço para operar e proteger |
| (c) Os dois | Mais robusto | Mais trabalho |

**Recomendação:** (b) para a plataforma, mantendo a consulta. Pode ficar para uma segunda fase.

---

## 7. Perguntas para a equipe da NotaBig

1. Quais campos do exemplo anexo não existem na NotaBig, ou têm outro nome?
2. Quais são os códigos de erro atuais para prazo de cancelamento vencido, empresa não habilitada e certificado vencido?
3. Como a NotaBig trata a NFS-e de cada município? Existe uma lista oficial de municípios e exigências?
4. O certificado devolve a data de validade? Em qual campo?
5. Qual o tempo máximo de resposta síncrona e o tempo típico de autorização?
6. Qual o prazo de homologação e quem é o contato técnico para os testes?

---

## 8. Critérios de aceite

A integração fica pronta quando:

- [ ] Todos os serviços REQ-01 a REQ-15 estão disponíveis em homologação.
- [ ] Reenviar a mesma referência não cria segunda nota, e devolve a nota existente.
- [ ] Os quatro estados (`processando_autorizacao`, `autorizado`, `erro_autorizacao`, `cancelado`) são devolvidos com o significado da seção 5.
- [ ] Certificado e CSC nunca aparecem em respostas.
- [ ] As decisões D1 a D4 estão fechadas por escrito.
- [ ] Uma nota de cada tipo (NF-e, NFC-e, NFS-e nacional e NFS-e municipal) foi emitida, consultada e cancelada em homologação, com XML e PDF baixados.
- [ ] Inutilização testada: primeira chamada inutiliza a faixa, repetição com a mesma chave não gera efeito novo.
- [ ] Erros de validação devolvem `detalhes` com o campo que falhou.
