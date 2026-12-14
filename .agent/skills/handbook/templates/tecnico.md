# ⚙️ Documentação Técnica · <Módulo>

> **Você está na Documentação Técnica.** Aqui está como o módulo foi construído, para quem mantém o código.
> Regras de negócio (IDs `RN-...`): [Especificação de Negócio](./negocio.md) · Em linguagem simples: [Visão Geral](./visao-geral.md)

| | |
|---|---|
| **Módulo** | <Módulo> (`<módulo>`) · camada <Base · Núcleo · Negócio · Reação> |
| **Situação** | <No legado · Em migração (fase N) · Migrado em DD/MM/AAAA> |
| **Código** | `apps/api/src/modulos/<módulo>/` · legado: `apps/server/src/features/<pasta>/` · painel: `apps/web/src/app/<tela>/` |
| **Atualizado em** | <DD/MM/AAAA> |

---

## 1. Escopo e responsabilidades

<O que o módulo faz e o que deixa para outros módulos (com link para a Documentação Técnica deles).>

---

## 2. Onde roda

| Parte | Legado (`apps/server`) | Sistema novo (`apps/api`) | Rota virada no nginx |
|-------|------------------------|---------------------------|----------------------|
| <Parte> | <arquivo> | <arquivo> | <sim (DD/MM/AAAA) · não> |

---

## 3. Arquitetura

### 3.1. Sistema novo

<Arquivos por camada: `index.ts` (o que expõe), `dominio/`, `aplicacao/` (um caso de uso por linha), `portas/`, `infra/`, `http/`. Só o que é do módulo; a estrutura geral está em `.agent/rules/backend-architecture.md`.>

### 3.2. Legado (enquanto existir)

<Controllers, services e repositórios do assunto no legado; armadilhas conhecidas.>

### 3.3. Painel

<Telas, `_components`, rotas de repasse e tipos usados.>

---

## 4. Modelo de dados

### 4.1. Diagrama

```
<diagrama ASCII ou mermaid das tabelas do schema do módulo e das referências por id a outros módulos>
```

### 4.2. `<schema>.<tabela>`: <papel>

| Coluna | Tipo | Regras |
|--------|------|--------|
| `<coluna>` | <TIPO> | <constraint, índice, RN relacionada> |

### 4.N. Migrações

| Migração | Descrição |
|----------|-----------|
| `<data>_<nome>` | <o que muda> |

---

## 5. Eventos

| Evento | Publicado quando | Quem escuta | Síncrono ou assíncrono |
|--------|------------------|-------------|------------------------|
| `<Evento>` | <condição> | `<módulo>` | <síncrono (na transação) · assíncrono (outbox)> |

---

## 6. <Mecanismos do domínio>

<Cálculos, algoritmos e integrações próprios do módulo (ex.: franquia fiscal, assinatura do token RS256, URL assinada do R2).>

| Item | Valor | Origem |
|------|-------|--------|
| <Item> | <Valor> | `<constante ou variável>` |

---

## 7. API

### 7.1. Rotas `/v2`

| Método e rota | Quem chama | Segurança | Resposta de sucesso |
|---------------|------------|-----------|---------------------|
| `<MÉTODO> /v2/<rota>` | <ERP · painel · público> | <admin · ERP · pública> | `<status>` + `{ data: <Schema> }` |

### 7.2. Rotas antigas atendidas pelo `legado-erp`

| Método e rota antiga | Caso de uso chamado | Teste de contrato |
|----------------------|---------------------|-------------------|
| `<MÉTODO> /erp/<rota>` | `<CasoDeUso>` | `<arquivo>` |

### 7.N. Erros

| Status | Código | Quando | Mensagem ao usuário |
|--------|--------|--------|---------------------|
| `<status>` | `<CODIGO>` | <condição> | "<texto exato>" |

---

## 8. Fluxos

### 8.1. <Fluxo>

1. <Passo>
2. <Passo>
3. <Desvio: condição → código de erro>

---

## 9. Segurança

| Ameaça | Mitigação | Teste que prova |
|--------|-----------|-----------------|
| <Ameaça> | <Mitigação no módulo> | `<teste>` |

---

## 10. Contrato com outros módulos

<O que o `index.ts` expõe (funções e tipos), o que o módulo consome de módulos acima e os eventos que escuta.>

---

## 11. Configuração

| Variável | Padrão | Regras |
|----------|--------|--------|
| `<VARIÁVEL>` | <padrão em `plataforma/config` ou no legado> | <validação; obrigatória em produção?> |

---

## 12. Observabilidade

<O que é registrado em log (e o que nunca é: segredos, chaves, tokens, CPF/CNPJ inteiro, XML), campos do log (requisição, licença, `X-ERP-Versao`) e onde ver.>

---

## 13. Tarefas agendadas

| Tarefa | Quando roda | O que faz |
|--------|-------------|-----------|
| `<nome>` | <agenda> | <efeito> |

---

## 14. Testes

### 14.1. Sistema novo

| Arquivo | Cobertura |
|---------|-----------|
| `<arquivo.test.ts>` | <o que cobre> |

Total: <N> testes (conferido em <AAAA-MM-DD> com `<comando>`).

### 14.2. Legado e contrato

| Arquivo | Cobertura |
|---------|-----------|
| `<arquivo.test.ts>` | <o que cobre> |

---

## 15. Operação

<Impacto em produção: migração aplicada no deploy, virada de rotas no nginx e como voltar, variáveis novas na VPS, passo manual.>

---

## 16. Limitações conhecidas e evolução

| Item | Situação |
|------|----------|
| <Item> | <Situação e caminho de evolução> |

---

## 17. Histórico de construção

| Spec | Entrega |
|------|---------|
| <NN> | <Entrega> |
