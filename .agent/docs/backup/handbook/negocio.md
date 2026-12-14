# 📐 Especificação de Negócio · Backup em nuvem

> **Você está na Especificação de Negócio.** Aqui estão as regras que o sistema **precisa** cumprir, numeradas para QA, produto e implantação.
> Em linguagem simples: [Visão Geral](./visao-geral.md) · Como foi construído: [Documentação Técnica](./tecnico.md)

| | |
|---|---|
| **Módulo** | Backup em nuvem (`backup`) |
| **Situação** | Em produção pelo legado desde 03/08/2026. Sistema novo pronto (specs BKP-01 a BKP-06), ainda sem receber chamadas: a virada é a BKP-07 |
| **Público** | Produto, QA, engenharia, suporte e implantação |
| **Atualizado em** | 03/12/2026 |

---

## 1. Objetivo

Guardar fora da loja uma cópia do banco de dados e das imagens do ERP de cada licença, para que a loja recupere o trabalho se perder o computador. O envio é automático, a cópia fica num armazenamento na nuvem que só a StartBig controla, e o suporte consegue baixar o backup de um cliente quando ele pede socorro.

---

## 2. Responsabilidades

| ✅ Backup é dono de | 🚫 Não é dono de |
|---|---|
| Decidir se um envio pode acontecer, quando e em que posição da sequência | Situação da licença, plano e vencimento (módulo `licenca`) |
| Guardar o histórico de envios de cada licença | Cadastro do cliente e nome exibido (módulo `identidade`) |
| Gerar os links temporários de envio e de download | Enviar e-mails, inclusive o aviso de retenção (hoje no legado; módulo `comunicacao` na fase 2) |
| Conferir se o arquivo chegou de fato à nuvem | Registro de auditoria em geral (módulo `auditoria`) |
| Limpar da nuvem o que não precisa mais ficar lá | O empacotamento do arquivo, que é feito pelo ERP da loja |

---

## 3. Atores

| Ator | Quem é | O que faz neste módulo |
|------|--------|------------------------|
| **ERP do servidor da loja** | O computador que é o servidor da licença | Envia backups, consulta a situação e restaura |
| **ERP de um caixa** | Outro computador da mesma loja | Nada: é recusado em tudo que é de backup |
| **Dono da loja** | Quem usa o ERP | Dispara o backup manual e restaura |
| **Admin da StartBig** | Quem usa o painel | Acompanha quem está em dia e baixa o backup de um cliente (suporte) |
| **Rotinas automáticas** | Tarefas que rodam sozinhas | Fecham envios abandonados, conferem a nuvem e limpam ciclos antigos e backups de quem saiu |

---

## 4. Entidades de negócio

| Entidade | Definição |
|----------|-----------|
| **Ciclo** | A semana de backup, identificada pela segunda-feira que a abriu, no horário de São Paulo |
| **Full** | O acervo inteiro (banco e imagens) num pacote só; é o primeiro envio do ciclo, sempre na posição 0 |
| **Fragmento** | Só o que mudou desde o envio anterior; ocupa as posições 1, 2, 3... do ciclo |
| **Corrente** | O full e os fragmentos confirmados de um ciclo, em ordem; é o que se baixa para restaurar |
| **Envio** | Um pedido de envio, com situação: emitido, confirmado, falhou ou removido |
| **Código do conteúdo** | Uma "impressão digital" do que a loja tem para enviar; muda quando o conteúdo muda |
| **Servidor da licença** | O único computador da loja que pode fazer backup |

---

## 5. Regras de negócio

### 5.1. Quem pode fazer backup

| ID | Regra |
|----|-------|
| **RN-BACKUP-01** | Só o **servidor da licença** envia, consulta e baixa backup. Qualquer outro computador da loja é recusado. |
| **RN-BACKUP-02** | Licença **sem servidor registrado** ganha como servidor o **primeiro computador** que chamar o backup. Se dois chegarem juntos, só um fica. |
| **RN-BACKUP-03** | Computador **revogado** (o servidor antigo, depois de uma troca) é recusado antes de qualquer outra regra, mesmo que o pedido venha mal preenchido. |
| **RN-BACKUP-04** | Só licença **ativa e dentro do vencimento** envia e baixa. Licença ativa com vencimento no passado é tratada como **vencida**. |
| **RN-BACKUP-05** | A licença de **teste** envia **um** full e nada mais: depois dele, novos envios são recusados; fragmentos são recusados sempre. |
| **RN-BACKUP-06** | A licença de teste **baixa** o backup pelas mesmas regras da licença paga. |

### 5.2. O envio

| ID | Regra |
|----|-------|
| **RN-BACKUP-07** | O ciclo é calculado **pela StartBig**, no horário de São Paulo; o ERP usa o ciclo informado pela StartBig. Pedido com ciclo diferente é recusado. |
| **RN-BACKUP-08** | Se outro computador da loja já está enviando (pedido emitido há **menos de 30 minutos**), o novo pedido recebe "aguarde", sem erro e sem gastar cota. |
| **RN-BACKUP-09** | Se o código do conteúdo é **igual ao do último envio confirmado**, a resposta é "pular": nada mudou, nada sobe. A comparação é sempre com o último **confirmado**, nunca com um pedido que não terminou. |
| **RN-BACKUP-10** | O primeiro envio de cada ciclo **tem de ser full**; fragmento sem full no ciclo é recusado. |
| **RN-BACKUP-11** | Há **um full por ciclo**: um segundo full no mesmo ciclo é recusado. |
| **RN-BACKUP-12** | Full **automático** com **menos da metade** do tamanho do último full é recusado como suspeito. O mesmo envio feito **manualmente** é aceito. Exatamente a metade é aceito. |
| **RN-BACKUP-13** | Cada licença pode pedir no máximo **4 envios por dia** (dia de São Paulo). Envios que falharam **não contam**. |
| **RN-BACKUP-14** | Cada envio tem entre **1 KB e 5 GB**. |
| **RN-BACKUP-15** | O link de envio vale **30 minutos** e só aceita o **tamanho exato** declarado no pedido. |
| **RN-BACKUP-16** | Se o link de envio não puder ser gerado, **nada é registrado**: a loja não perde cota nem fica travada. |

### 5.3. A confirmação

| ID | Regra |
|----|-------|
| **RN-BACKUP-17** | Um envio só fica **confirmado** depois que a StartBig confere que o arquivo **existe na nuvem com o tamanho declarado**. O aviso do ERP sozinho não basta. |
| **RN-BACKUP-18** | Arquivo ausente ou com tamanho diferente marca o envio como **falhou** e pede para refazer. |
| **RN-BACKUP-19** | Uma licença só confirma os **próprios** envios. |
| **RN-BACKUP-20** | Quando o ERP avisa que o envio falhou, o envio vira **falhou** e a vaga da cota volta. |

### 5.4. A restauração

| ID | Regra |
|----|-------|
| **RN-BACKUP-21** | Restaurar entrega a **corrente inteira** do ciclo, em ordem (sem ciclo informado, o corrente). |
| **RN-BACKUP-22** | Corrente **sem full** não restaura nada e é recusada. |
| **RN-BACKUP-23** | Se um elo sumiu da nuvem, a corrente é **cortada no primeiro buraco** e a resposta diz quais elos faltam e até que dia a restauração chega. |
| **RN-BACKUP-24** | Os links de download valem **5 minutos**; o ERP pede de novo o que faltar. |

### 5.5. Painel e suporte

| ID | Regra |
|----|-------|
| **RN-BACKUP-25** | O painel lista **todas** as licenças, inclusive as que **nunca** enviaram, nesta ordem: nunca fez, atrasadas, em dia, sem direito; dentro do grupo, a mais parada primeiro. |
| **RN-BACKUP-26** | Licença **atrasada** é a que tem direito e está há mais de **36 horas** sem envio confirmado; conta o envio mais recente (fragmento ou full). |
| **RN-BACKUP-27** | Licença de teste, não ativa ou vencida aparece como **sem direito**. |
| **RN-BACKUP-28** | O suporte baixa **um elo por vez**; sem dizer qual, recebe o **full** do ciclo corrente. O suporte baixa mesmo de licença sem direito. |
| **RN-BACKUP-29** | Todo download feito pelo suporte fica **registrado** com quem baixou, de que cliente, quando e de onde (IP). |

### 5.6. Limpeza

| ID | Regra |
|----|-------|
| **RN-BACKUP-30** | Um ciclo antigo só sai da nuvem quando existe um ciclo **mais novo com full confirmado**, e esse full é **conferido na nuvem** na hora da limpeza. Fica sempre **1 ciclo antigo** de reserva. |
| **RN-BACKUP-31** | Licença **não ativa** que tem na nuvem um backup confirmado com mais de **90 dias** perde todo o backup na nuvem (arquivos e histórico). Licença ativa nunca perde por idade. |
| **RN-BACKUP-32** | O histórico de envios com mais de **180 dias** é apagado (os arquivos não dependem disso). |
| **RN-BACKUP-33** | Pastas da nuvem de licenças que **não existem mais** são apagadas; se a lista de licenças vier vazia, nada é apagado. |
| **RN-BACKUP-34** | Envio emitido e não confirmado em **60 minutos** vira **falhou**, para devolver a vaga da cota. |
| **RN-BACKUP-35** | Toda limpeza tem um **modo simulação**, que mostra o que seria apagado e o que fica, sem apagar nada. |

---

## 6. Casos de uso

### UC-BACKUP-01 · Enviar o backup do dia

- **Ator:** ERP do servidor da loja
- **Pré-condição:** licença ativa; o computador é o servidor da licença
- **Fluxo principal:** 1. O ERP consulta a situação e lê o ciclo e se o próximo envio é full. 2. Pede autorização com o tipo, o tamanho e o código do conteúdo. 3. Recebe o link e envia o arquivo direto para a nuvem. 4. Avisa que terminou. 5. A StartBig confere o arquivo e confirma.
- **Fluxos alternativos:** nada mudou → "pular" (RN-BACKUP-09); outro computador enviando → "aguarde" (RN-BACKUP-08); limite do dia → recusado (RN-BACKUP-13); full muito menor → recusado (RN-BACKUP-12); arquivo não chegou → falhou (RN-BACKUP-18).

### UC-BACKUP-02 · Restaurar

- **Ator:** ERP do servidor da loja (dono da loja)
- **Pré-condição:** licença com direito (RN-BACKUP-04 e 06)
- **Fluxo principal:** 1. O ERP pede a corrente do ciclo. 2. Recebe os links do full e dos fragmentos, em ordem. 3. Baixa e aplica um por um.
- **Fluxos alternativos:** nenhum backup no ciclo → recusado; só fragmentos → recusado (RN-BACKUP-22); elo ausente → corrente cortada (RN-BACKUP-23).

### UC-BACKUP-03 · Acompanhar os backups

- **Ator:** Admin da StartBig
- **Fluxo principal:** 1. Abre "Backups" no painel. 2. Vê o resumo (com direito, em dia, atrasados, nunca fez) e a lista. 3. Abre o histórico de uma licença.

### UC-BACKUP-04 · Baixar o backup de um cliente (suporte)

- **Ator:** Admin da StartBig
- **Fluxo principal:** 1. Na linha da licença, clica em "Baixar" e confirma. 2. Recebe o arquivo com o nome do cliente, o tipo e a data. 3. O download fica registrado (RN-BACKUP-29).
- **Fluxos alternativos:** elo inexistente ou arquivo apagado → aviso de não encontrado.

---

## 7. Ciclo de vida de um envio

```
Emitido ──(arquivo conferido na nuvem)──▶ Confirmado ──(ciclo superado, limpeza)──▶ Removido
   │
   ├──(ERP avisa a falha · arquivo ausente ou de outro tamanho)──▶ Falhou
   └──(60 minutos sem confirmação)──────────────────────────────▶ Falhou
```

O envio removido continua no histórico: o arquivo saiu da nuvem, mas o registro de que existiu fica.

---

## 8. Mensagens ao usuário

| Situação | Mensagem |
|----------|----------|
| Licença não encontrada | "Licença não encontrada." |
| Computador revogado | "Esta máquina não é mais o servidor desta licença." |
| Não é o servidor | "Esta máquina não é mais o servidor desta licença. O backup só é aceito do servidor atual." |
| Pedido sem a identificação do computador | "O token não tem a identificação da máquina." |
| Licença de teste que já usou o full | "O período de teste permite um backup completo. Assine para ter backups contínuos." |
| Licença não ativa (ex.: suspensa) | "Licença suspensa — backup em nuvem indisponível." |
| Licença vencida pela data | "Licença vencida — backup em nuvem indisponível até a renovação." |
| Ciclo diferente | "O ciclo corrente é 2026-11-30, não 2026-11-23. Releia o /status antes de enviar." |
| Fragmento sem full | "O ciclo 2026-11-30 ainda não tem full confirmado. O próximo envio precisa ser full." |
| Segundo full no ciclo | "O ciclo 2026-11-30 já tem full confirmado. Envie fragmento até a próxima segunda." |
| Full suspeito | "Full de 39.1 KB é muito menor que o anterior (97.7 KB). Envio automático recusado para não autorizar a limpeza do ciclo antigo. Se a redução é esperada, refaça pelo botão manual." |
| Limite diário | "Limite de 4 envios por dia já atingido nesta licença. Tente amanhã." |
| Outro computador enviando | "Outro terminal já está enviando o backup de hoje." |
| Nada mudou | "Nada mudou desde o último envio confirmado." |
| Arquivo não chegou | "O arquivo não foi encontrado na nuvem. Refaça o envio." |
| Tamanho diferente | "O arquivo na nuvem tem tamanho diferente do informado. Refaça o envio." |
| Nenhum backup no ciclo | "Nenhum backup confirmado no ciclo 2026-11-30 para esta licença." |
| Corrente sem full | "O ciclo 2026-11-30 não tem full confirmado — os fragmentos sozinhos não restauram nada." |
| Arquivo apagado da nuvem | "O backup registrado não está mais disponível na nuvem." |
| Suporte pede elo inexistente | "Nenhum elo de sequência 7 confirmado no ciclo 2026-11-30 desta licença." |
| Nuvem sem configuração | "Backup em nuvem não está configurado neste servidor." |

As datas e os números nas mensagens acima são exemplos.

---

## 9. Prazos e limites

| Item | Valor |
|------|-------|
| Envios por licença por dia | 4 (configurável pela StartBig) |
| Tamanho de um envio | de 1 KB a 5 GB |
| Validade do link de envio | 30 minutos |
| Validade do link de download | 5 minutos |
| Espera entre computadores da loja | 30 minutos |
| Envio abandonado vira falha | 60 minutos |
| Queda suspeita de full | menos de 50% do anterior |
| Licença atrasada no painel | mais de 36 horas sem envio |
| Ciclos antigos guardados | 1 |
| Backup de licença não ativa | apagado quando um backup confirmado dela passa de 90 dias |
| Avisos por e-mail antes de apagar | aos 75 e aos 83 dias (pelo legado) |
| Histórico de envios | 180 dias |
| Histórico no ERP · no painel | 30 · 50 envios mais recentes |

---

## 10. Decisões de negócio

### ADR-001 · Construir antes do Portão A; virar depois

- **Aceita em:** 01/12/2026
- **Contexto:** o sistema novo do backup não depende da versão nova do ERP para ser escrito e testado.
- **Decisão:** construir agora; mudar quem responde as lojas só depois do Portão A, com a LIC-05 em produção e os contratos verdes.
- **Consequências aceitas:** o backup fica pronto antes de poder virar.
- **Como reverter:** parar o trabalho; nada em produção depende desta decisão.

### ADR-002 · Duas gravações fora da tabela de backup durante a transição

- **Aceita em:** 01/12/2026
- **Contexto:** para responder igual ao legado, o backup precisa registrar o servidor da licença (RN-BACKUP-02) e o download do suporte (RN-BACKUP-29), dados de outros módulos.
- **Decisão:** gravar os dois por adaptadores próprios, até os donos (licença e auditoria) migrarem.
- **Consequências aceitas:** duas exceções temporárias à regra de cada módulo gravar só o que é dele.
- **Como reverter:** só depois que o dono de cada dado assumir a regra.

---

## 11. Fora do escopo atual

- Envio do full em partes (acima de 5 GB) — acordo D-11, depois da virada, com mudança no ERP.
- Aviso de retenção e de atraso pelo sistema novo — fase 2 (`comunicacao`).
- Tela de backups usando as rotas novas — spec do painel depois da virada.
