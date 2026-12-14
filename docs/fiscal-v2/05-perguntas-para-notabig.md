# Fiscal v2 · 05. Perguntas para a equipe da NotaBig

> **Parcialmente superado em 2026-12-12.** O OpenAPI atualizado respondeu ou tornou obsoletas a maioria destas perguntas (cadastro de empresa, token da loja, CSC, protocolo, carta, inutilização...). A lista vigente é o Anexo B do [`09-plano-primeira-entrega-notabig.md`](./09-plano-primeira-entrega-notabig.md) (N1 a N10); o mapa de respostas está no Anexo A. **Não envie esta mensagem como está.**

| Campo | Valor |
|-------|-------|
| Tipo | Texto pronto para enviar. **Não foi enviado**: não há canal de envio disponível daqui |
| Data | 2026-12-11 |
| Origem | V1 a V24 de `02-planejamento-nfe-mvp.md` §4 e `04-empresa.md` §7, e as perguntas da seção 7 da especificação |

**Antes de enviar:** o texto não contém dados de clientes, CNPJ real nem nome de pessoas. Confira se o canal de envio é o oficial da NotaBig.

---

## Mensagem para enviar

> Olá, equipe da NotaBig.
>
> Estamos planejando a substituição da Focus NFe pela NotaBig para NF-e, NFC-e e NFS-e. Recebemos a especificação e o exemplo de OpenAPI. Para fechar o desenho, precisamos das respostas abaixo. Organizamos por prioridade: as primeiras bloqueiam o início da integração.
>
> **Bloqueantes**
>
> **P1. Contrato oficial.** O exemplo de OpenAPI diz que não é o contrato. Quando teremos o contrato oficial? Ele precisa conter todos os campos do payload de NF-e, NFC-e e NFS-e.
>
> **P2. Protocolo de autorização.** A consulta da nota (`GET /v1/nfe/{ref}`) não traz o `protocolo`. A inutilização traz. Podem incluir o protocolo na consulta e na emissão? Nossa emissão imprime e arquiva a nota com esse dado.
>
> **P3. Habilitação da empresa.** A resposta da empresa não indica se ela está habilitada para NF-e, NFC-e e NFS-e. Existe um campo para isso? Se a habilitação é feita pela equipe da NotaBig, como acompanhamos o resultado?
>
> **P4. Token da loja.** Depois de cadastrar a empresa, como obtemos o token que a loja usa para emitir? Existe um token por ambiente, ou um só?
>
> **P5. Ambiente.** Uma empresa tem um ambiente só (`ambiente` na empresa), ou podemos ter a mesma empresa em homologação e em produção ao mesmo tempo? Hoje a Focus trabalha com os dois tokens por empresa.
>
> **P6. Validade do certificado.** O certificado é só de escrita. Podem devolver a data de validade na resposta da empresa, sem o arquivo e sem a senha?
>
> **Inutilização**
>
> **P7. Chave obrigatória.** O cabeçalho `Idempotency-Key` é obrigatório na inutilização. Aceitam uma chave que nós mesmos gerarmos a partir da faixa (CNPJ, série e números) quando a loja não enviar uma?
>
> **P8. Ano.** A inutilização tem campo de ano? Como a NotaBig define o ano do evento quando não recebe um?
>
> **P9. CNPJ.** Na inutilização, o `cnpj` vai no corpo. Confirmem que é o CNPJ do emitente da ficha, e que a NotaBig recusa CNPJ divergente.
>
> **Respostas que mudam o comportamento do ERP**
>
> **P10. Carta de correção.** A rota responde 202 (assíncrona). A Focus responde de forma síncrona, com o resultado da SEFAZ. Como consultamos o resultado? Existe um status final que devemos aguardar?
>
> **P11. Emissão.** A emissão responde 202 para nota nova e 200 para nota já existente. Confirmem que a nota existente volta com o mesmo corpo da nota nova, e que o `status` pode ser `erro_autorizacao` nesse caso.
>
> **P12. Completa.** Com `completa=true`, os links de XML e PDF aparecem. Eles são URLs absolutas? Por quanto tempo ficam válidos?
>
> **P13. Estados.** Existe um estado para nota denegada pela SEFAZ? O enum atual tem `erro_autorizacao` e `cancelado`, mas não `denegado`.
>
> **P14. Autenticação.** Na especificação, a recomendação é Bearer por loja e parceiro. Na lista de serviços, a recomendação é Bearer com chave separada por loja e por parceiro. Qual vale?
>
> **P15. Cancelamento de NFS-e.** O exemplo usa `DELETE` para cancelar NFS-e nacional e municipal. Confirmem o verbo e se a justificativa vai no corpo.
>
> **Para a NFC-e (fase 2, mas precisamos saber agora)**
>
> **P16. QR Code e URL de consulta.** A resposta da NFC-e tem `qrcode` e `url_consulta`? Sem eles, o cupom não sai impresso corretamente.
>
> **P17. CSC.** Como o CSC (id e código) é cadastrado, e quem o guarda? Ele volta em alguma resposta?
>
> **Prazos e ambiente**
>
> **P18. Tempos.** Qual o tempo máximo de resposta síncrona e o tempo típico de autorização?
>
> **P19. Códigos de erro.** Quais são os códigos para: prazo de cancelamento vencido, empresa não habilitada, certificado vencido e nota não encontrada?
>
> **P20. Homologação.** Qual o prazo para homologação, quem é o contato técnico e como recebemos as credenciais de homologação?
>
> **P21. Municípios.** Existe uma lista oficial de municípios com a rota de NFS-e e as exigências de cada um? Como ela é atualizada?
>
> **Cadastro de empresa (revisão após ler o exemplo de OpenAPI)**
>
> Nosso desenho assume que a NotaBig valida o certificado (arquivo, senha, validade e CNPJ da empresa) e devolve, **na resposta do cadastro**, o token da loja e a validade do certificado. As perguntas P4, P6 e P22 a P29 confirmam isso.
>
> **P22. Token na consulta e na atualização da empresa.** `GET` e `PUT /v1/empresas/{id}` usam o token da loja, mas ele só existe depois do cadastro. Podemos usar o token de parceiro nessas duas rotas?
>
> **P23. Atualização parcial.** O `PUT` exige os campos obrigatórios da empresa. Podemos enviar só o certificado, ou só o CSC? Se um campo for omitido, o valor que já existe é mantido ou apagado? Existe `PATCH`?
>
> **P24. Campos do cadastro.** A inscrição estadual é obrigatória mesmo para MEI e prestador de serviço? O regime `4` (MEI) é aceito? Existem `complemento`, `email`, `telefone` e login e senha da prefeitura (NFS-e municipal)? O `codigo_municipio` do endereço é obrigatório?
>
> **P25. CNPJ duplicado.** Cadastrar um CNPJ que já existe devolve qual status e qual código de erro?
>
> **P26. Servidores e ambiente.** O cadastro da empresa vive no servidor de produção, no de homologação, ou nos dois? Uma empresa em homologação e a mesma em produção são registros separados?
>
> **P27. Certificado no cadastro.** O certificado pode ir já no `POST` da empresa, ou só no `PUT`? Quais são os códigos de erro para senha incorreta, CNPJ do certificado diferente do da empresa, certificado vencido e arquivo inválido?
>
> **P28. Emitir sem reenviar o certificado.** Depois de enviado, o certificado fica guardado na NotaBig, de modo que a emissão use só o token da loja? O que acontece com o token quando o certificado é trocado ou vence? Como o token é renovado e revogado?
>
> **P29. Consultar ou rotacionar o token.** O token da loja aparece só na resposta do cadastro, ou podemos consultá-lo de novo? Existe rotação e revogação? Se a nossa gravação falhar logo após a criação, como recuperamos o token?
>
> **Emissão (revisão após fechar o desenho do núcleo)**
>
> **P30. Recusa na emissão.** Quando a emissão é recusada com 422 (dados fiscais inválidos), a `ref` fica registrada ou continua livre? Podemos reenviar a mesma `ref` depois de corrigir os dados?
>
> **P31. Mesma referência em processamento.** Se a mesma `ref` chega enquanto a nota ainda está em `processando_autorizacao`, a resposta é 200 com o estado atual? O reenvio nunca gera uma segunda nota?
>
> Obrigado. Podemos marcar uma conversa de 30 minutos para as questões P1 a P9 e P22 a P31?

---

## Notas internas (não enviar)

| Pergunta | Por que importa para nós | O que acontece se a resposta for "não" |
|----------|--------------------------|----------------------------------------|
| P1 | Sem contrato oficial, o mapper de NF-e é suposição | Adiamos M3 até a resposta. Não começamos com o exemplo |
| P2 | Sem protocolo, o ERP não imprime nem arquiva a nota | Bloqueia o MVP de NF-e (V11) |
| P3 e P4 | Sem habilitação e sem token da loja, a verificação e a emissão não funcionam | Verificação só local. Emissão depende do token |
| P5 | Define se homologação e produção convivem na mesma empresa | Testes de uma loja em produção exigem outro CNPJ (V24) |
| P7 | Sem a chave derivada, a inutilização exige que o ERP gere a chave | Mudança no ERP (não só no servidor) |
| P10 e P11 | Mudam o que o ERP lê na carta e na emissão | Precisamos confirmar com o time do ERP (P4 do planejamento) |
| P14 | Duas recomendações diferentes nos documentos deles | Escolhemos depois, mas precisa estar fechado antes da homologação |
| P15 | Nossa nota anterior sobre esse ponto estava errada: o ERP chama `POST`, e o `DELETE` é só na Focus | Corrigimos nosso texto. A decisão é interna |
| P22 | Sem token de parceiro em `/empresas/{id}`, não há como enviar o certificado (V25) | Bloqueia o cadastro. Só se resolve com outro desenho de token |
| P23 | Se o `PUT` apagar campo omitido, cada envio de CSC ou certificado precisa reenviar a empresa inteira (V26) | Lemos a empresa, juntamos e reenviamos, sem apagar o certificado: depende de P27 |
| P24 | MEI, IE opcional e login da prefeitura existem no legado (V27) | MEI e NFS-e municipal ficam de fora até a resposta |
| P25 | Define como tratamos a corrida entre dois cadastros (V28) | Seguimos com a busca antes de criar e o CNPJ único local |
| P26 | Define onde o cadastro mora (V29), junto com P5 | Assumimos um ambiente por empresa (D7) |
| P27 | Define se o cadastro é 1 ou 2 chamadas e a clareza das mensagens (V30) | Validamos o certificado localmente e mostramos nossa mensagem |
| P28 | Confirma o desenho "enviar o certificado uma vez e emitir só com token" | Sem a resposta, o desenho do token fica em aberto (V23) |
| P30 | Define se a `ref` pode ser reenviada depois de um 422 (estado `recusada` em `08`) | Se a `ref` ficar presa, o ERP precisa gerar `ref` nova a cada correção |
| P31 | Confirma que o reenvio durante o processamento é seguro (E2 em `08`) | Sem isso, o reenvio após timeout pode duplicar |
| P29 | O token pode ser entregue uma única vez (R6 em `07`) | Sem consulta nem rotação, uma falha de gravação deixa a loja sem emitir. Exige gravar o token antes de qualquer outro passo |
