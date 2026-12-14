# NotaBig: serviços necessários para substituir a Focus NFe

| Campo | Valor |
|-------|-------|
| Status | **Rascunho para discussão.** Nada aqui foi aprovado nem implementado. |
| Data | 2026-12-09 |
| Base | Mapa da integração atual: `docs/focus-rotas-mapeamento.md` (21 operações, 17 caminhos) |
| Contrato de exemplo | `docs/notabig-openapi.exemplo.yaml` (OpenAPI 3.1, **não é o contrato oficial**) |

---

## 1. Objetivo

A NotaBig precisa cobrir **tudo** o que o ERP e o painel usam hoje na Focus NFe, para que a troca seja só de endereço e de cliente HTTP, sem mudar a regra fiscal do ERP.

"Substituir integralmente" aqui quer dizer três coisas:

1. **Mesmos casos de uso:** emitir, consultar, cancelar, inutilizar, carta de correção, NFS-e nacional e municipal, e cadastro de empresa.
2. **Mesmo comportamento de idempotência:** reenviar a mesma referência não gera outra nota.
3. **Mesmos estados de nota:** o ERP reage a `autorizado`, `cancelado`, `processando_autorizacao` e `erro_autorizacao`.

---

## 2. Resumo dos serviços

Cada serviço tem um código (S1, S2...). Os números `#` referem-se às 21 operações do mapa da Focus.

| Código | Serviço | O que faz | Equivalente na Focus | Obrigatório para substituir |
|--------|---------|-----------|----------------------|-----------------------------|
| S1 | Emissão de NF-e | Recebe a nota, valida e envia para autorização | #1 | Sim |
| S2 | Emissão de NFC-e | Igual à NF-e, com CSC | #2 | Sim |
| S3 | Consulta de nota por referência | Devolve estado, chave, número e (com `completa`) links de XML e PDF | #3, #4, #11, #14 | Sim |
| S4 | Cancelamento de NF-e e NFC-e | Cancela nota autorizada com justificativa | #5, #6 | Sim |
| S5 | Carta de correção (só NF-e) | Envia correção de dados que não alteram o valor | #7 | Sim |
| S6 | Inutilização de numeração | Inutiliza uma faixa de números (NF-e e NFC-e) | #8, #9 | Sim |
| S7 | NFS-e nacional | Emite, consulta e cancela pelo padrão nacional | #10, #11, #12 | Sim, se o cliente usar a rota nacional |
| S8 | NFS-e municipal | Emite, consulta e cancela pela rota da prefeitura | #13, #14, #15 | Sim, se o cliente usar a rota municipal |
| S9 | Consulta de município | Busca por código IBGE ou por nome + UF, com exigências e rota de NFS-e | #16, #17 | Sim |
| S10 | Cadastro de empresa emitente | Cria, consulta (por CNPJ e por id), atualiza | #18, #19, #20, #21 | Sim |
| S11 | Certificado digital A1 | Recebe e guarda o certificado com a senha | #21 (dentro da atualização da empresa) | Sim |
| S12 | CSC para NFC-e | Recebe e guarda o id e o código do CSC | #21 (dentro da atualização da empresa) | Sim, se houver NFC-e |
| S13 | Rota de NFS-e da empresa | Grava se a empresa usa a rota nacional ou a municipal | #21 (troca de rota) | Sim |
| S14 | Consulta de habilitação | Diz se a empresa está pronta para emitir cada tipo de nota | #18, #20 (via o ERP e o painel) | Sim (pode ser feito pela plataforma, a partir de S10) |
| S15 | Arquivos da nota (XML e PDF) | Dá os links para baixar o XML e o DANFE ou PDF | `completa=1` em #3, #4, #11, #14 | Sim |

**Observação:** a ativação de emissão (E16 do mapa) **não é um serviço da NotaBig**. É uma sequência de chamadas que o legado faz: cadastrar a empresa, atualizar a empresa e gravar a rota. Na NotaBig, o equivalente seria a plataforma chamar S10 a S13 nessa ordem.

---

## 3. Detalhe de cada serviço

### S1 e S2: emissão de NF-e e NFC-e

- **Entrada:** dados da nota (natureza da operação, emitente, destinatário, itens, impostos, pagamentos) e uma **referência** criada pelo chamador.
- **Comportamento:** responde logo com `processando_autorizacao`. O resultado final sai depois, na consulta (S3).
- **Idempotência:** a referência chega como query `?ref=`. Se ela já existir, a NotaBig devolve a nota existente, sem emitir outra.
- **Ambiente:** a empresa diz se é produção ou homologação. No legado, `ambiente = 1` é produção e qualquer outro valor é homologação. **Confirmar** (ponto 4 do mapa).
- **Pré-requisito:** a empresa precisa estar habilitada (S14) e ter certificado (S11). A NFC-e também precisa de CSC (S12).

### S3: consulta por referência

- **Caminho:** `GET` com a referência (no caminho).
- **Estados que o ERP entende:** `processando_autorizacao`, `autorizado`, `erro_autorizacao`, `cancelado`.
- **Com `completa=true`:** devolve também `caminho_xml`, `caminho_pdf`, código e mensagem da SEFAZ.
- **Para o ERP:** é a forma que o mapa mostra para saber o resultado final. Não aparece nenhum recebimento de aviso (webhook) no mapa. Ver ponto em aberto A3.

### S4: cancelamento

- **Entrada:** justificativa (mínimo de 15 caracteres, no padrão fiscal).
- **Regra:** só cancela nota `autorizado`, e só dentro do prazo fiscal. Prazo vencido devolve erro de regra de negócio, não erro técnico.

### S5: carta de correção

- **Só NF-e.** A NFC-e não tem carta de correção.
- **Entrada:** texto da correção (mínimo de 15 caracteres).
- **Comportamento:** é assíncrona, como a emissão.

### S6: inutilização

- **Identificação:** não tem referência, porque o evento é a própria faixa: CNPJ, série, número inicial e número final.
- **Idempotência:** como não há referência, a proteção contra envio duplicado precisa vir de uma **chave enviada pelo chamador** (no exemplo, o cabeçalho `Idempotency-Key`). Ver ponto em aberto A2.
- **Separado por tipo:** NF-e e NFC-e têm rotas próprias, por causa da série.

### S7 e S8: NFS-e nacional e municipal

- **Duas rotas, uma por empresa.** Hoje cada empresa tem uma rota gravada (`nfseRota`). O ERP escolhe a rota pelo cadastro, não pela nota.
- **Mesma forma de chamada:** emitir (com referência), consultar (por referência) e cancelar.
- **Campos variam por município:** código de tributação, alíquota e tomador podem exigir campos diferentes. A consulta de município (S9) diz o que é exigido.
- **Cancelamento:** a nacional e a municipal têm rotas `DELETE` separadas no legado. Na NotaBig, decidir se mantém o `DELETE` ou troca por `POST` com justificativa (o exemplo usa `DELETE`, para ficar parecido com a Focus).

### S9: consulta de município

- **Por código IBGE:** devolve o município, a rota de NFS-e e as exigências.
- **Por nome e UF:** só é usada quando o emitente não tem código IBGE.
- **Cache:** o legado guarda o resultado por um dia e só refaz a busca quando vence ou quando alguém força (painel). A NotaBig pode guardar do mesmo jeito, ou atualizar sob demanda.

### S10: cadastro de empresa

- **Criar:** CNPJ, razão social, inscrições, regime tributário, endereço, ambiente.
- **Consultar:** por CNPJ (busca) e por id (dados completos).
- **Atualizar:** dados da empresa, certificado, CSC e rota de NFS-e.
- **Segurança:** certificado e CSC são **só de escrita**. Nunca devolvidos na resposta. Confirmar se a NotaBig aceita isso.
- **Autenticação:** a plataforma usa um token de parceiro para esta parte, separado do token de cada loja (ver seção 4).

### S11, S12 e S13: certificado, CSC e rota

- **Certificado A1:** arquivo em base64 e senha. Precisa validade e data de vencimento devolvidas, para o painel avisar.
- **CSC:** id e código, para a NFC-e.
- **Rota de NFS-e:** `nacional`, `municipal` ou vazio. Trocar a rota não pode mudar notas já emitidas.

### S14: habilitação

- Responde, por tipo de nota (NF-e, NFC-e, NFS-e), se a empresa está pronta.
- Hoje o legado monta esse diagnóstico lendo a empresa na Focus (#18 e #20). Na NotaBig, pode ser calculado com os dados da própria plataforma, sem chamada externa. Ver ponto em aberto A4.

### S15: arquivos da nota

- Links de XML e PDF só aparecem quando a nota está autorizada (ou cancelada).
- O legado monta a URL completa a partir do caminho que a Focus devolve (`urlAbsolutaFocus`). A NotaBig deve devolver URL completa, para o ERP não depender do domínio.

---

## 4. Regras que valem para todos os serviços

| Regra | Como funciona hoje (Focus) | Proposta para a NotaBig |
|-------|----------------------------|--------------------------|
| **Autenticação** | Token enviado como usuário do Basic Auth, com senha vazia | Decidir: manter Basic Auth (migração mais simples) ou usar Bearer (padrão mais comum). Ver A1. |
| **Idempotência de emissão** | `?ref=` em NF-e, NFC-e e NFS-e | Mesma regra. Reenvio da mesma `ref` devolve a nota já criada, com status 200. |
| **Idempotência de inutilização** | A inutilização não tem `ref`, então a Focus não tem como reconhecer repetição pela referência | Chave do chamador (`Idempotency-Key`). Ver A2. |
| **Assíncrono** | Emissão responde antes da autorização; resultado por consulta | Mesma regra. Ver A3 sobre aviso automático. |
| **Erros** | Erros da Focus são repassados pelo legado | Formato único `{codigo, mensagem, detalhes}`. O ERP decide pelo `codigo`, nunca pelo texto. |
| **Ambiente** | Número na empresa (`1` = produção) | Mesma ideia, com valores explícitos (`1` produção, `2` homologação). Ver ponto 4 do mapa. |
| **Referência** | Texto criado pelo chamador | Máximo de 60 caracteres. Única por tipo de nota. |

---

## 5. O que fica fora da NotaBig

Estes itens são **regras de negócio da plataforma**, não chamadas à Focus. Não precisam de serviço na NotaBig:

- Franquia de notas, consumo mensal e notas extras.
- Fechamento de excedentes (cron que fala com Stripe e e-mail).
- Licença do cliente e a regra de qual módulo está ativo.
- Cache de município na plataforma (só a consulta em si é da NotaBig).

---

## 6. Pontos em aberto (decisões)

Cada decisão traz alternativas, recomendação e a opção de adiar.

### A1. Forma de autenticação

| Alternativa | Vantagem | Desvantagem |
|-------------|----------|-------------|
| (a) Basic Auth, igual à Focus | Cliente do ERP não muda | Padrão mais fraco e menos comum |
| (b) Bearer token | Padrão atual, fácil de auditar | Muda o cliente do ERP e do painel |
| (c) Bearer com chave por loja e por parceiro, separadas | Isola o token da loja do token da plataforma | Mais trabalho para configurar |

**Recomendação:** (c), porque a plataforma já separa os dois tipos de chamada no exemplo. **Pode adiar** até o começo da integração, desde que a decisão seja tomada antes da homologação.

### A2. Idempotência da inutilização

| Alternativa | Vantagem | Desvantagem |
|-------------|----------|-------------|
| (a) Cabeçalho `Idempotency-Key` enviado pelo chamador | Simples e padrão | Quem chama precisa gerar a chave certa |
| (b) Chave derivada da faixa (CNPJ + série + números) | Não depende do chamador | Bloqueia uma nova inutilização legítima da mesma faixa |
| (c) Consulta antes de inutilizar | Evita envio repetido | Duas chamadas, e a SEFAZ pode responder fora de ordem |

**Recomendação:** (a) com a chave derivada da faixa como padrão, se o ERP não enviar uma. **Pode adiar** até o ERP confirmar o que envia.

### A3. Aviso automático do resultado

| Alternativa | Vantagem | Desvantagem |
|-------------|----------|-------------|
| (a) Só consulta periódica pelo ERP (como hoje) | Nada novo para o ERP | Atraso e carga de consultas |
| (b) Webhook da NotaBig para a plataforma | Resultado chega na hora | Mais um serviço para operar e proteger |
| (c) Ambos: webhook e consulta de reserva | Robusto | É o que dá mais trabalho |

**Recomendação:** (b) para a plataforma, mantendo a consulta do ERP como hoje. **Pode adiar**, porque a consulta já funciona.

### A4. Habilitação calculada onde

| Alternativa | Vantagem | Desvantagem |
|-------------|----------|-------------|
| (a) Plataforma calcula com os próprios dados (S14 local) | Sem chamada externa | Precisa manter a regra em um lugar só |
| (b) Consulta a NotaBig (S10) a cada vez | Sempre atualizado | Mais chamadas e mais falhas possíveis |
| (c) Consulta a NotaBig e guarda o resultado | Equilíbrio | Pode ficar desatualizado até a próxima consulta |

**Recomendação:** (c). **Pode adiar** até a fase de cadastro.

---

## 7. Pontos do mapa que ainda não foram confirmados

Estes pontos vêm da seção 7 de `docs/focus-rotas-mapeamento.md` e **precisam ser resolvidos antes** de a NotaBig substituir a Focus:

1. **Quem chama as rotas do ERP:** o código do ERP desktop não está neste repositório.
2. **Os caminhos e campos da Focus** foram lidos só no código. A documentação oficial não foi consultada.
3. **O que acontece em produção:** quais fichas caem em cada caminho condicional (rota de NFS-e, cache, `focusEmpresaId` nulo). Precisa de consulta ao banco de produção, com aprovação.
4. **Valor de `ambiente` em produção:** assumido como `1` = produção.
5. **Roteamento do nginx:** `infra/nginx/` não foi lido nesta análise.
6. **Testes:** `apps/server/test/focus-nfe/` e `apps/server/test/fiscal/` ficaram fora do mapa.

---

## 8. Critério para dizer que a NotaBig substitui a Focus

- [ ] Todas as 21 operações da seção 2 têm equivalente na NotaBig, com o mesmo efeito.
- [ ] Idempotência de emissão testada: reenvio da mesma `ref` não cria segunda nota.
- [ ] Os quatro estados (`processando_autorizacao`, `autorizado`, `erro_autorizacao`, `cancelado`) são devolvidos com o mesmo significado.
- [ ] Os pontos A1 a A4 foram decididos.
- [ ] Os pontos da seção 7 foram confirmados.
- [ ] Testes de contrato com respostas gravadas da Focus, como já é feito no backup, passam contra a NotaBig.
- [ ] Ensaio em homologação com uma empresa de teste, emitindo uma nota de cada tipo.
