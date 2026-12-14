# ADR-002 — Monólito modular com fronteiras verificadas no CI

- **Status:** Aceita em 2026-11-25 (Plano de Refatoração)
- **Módulos afetados:** todos

## 1. Contexto

No legado, o fiscal lê a tabela de licença em 8 lugares, uma única tarefa agendada mexe em cinco assuntos, 17 arquivos acessam o Prisma direto e até o guard do ERP (em `core/`) depende de um serviço de `features/`. O `DispositivoService` cresceu para 1.165 linhas. Mudar uma regra exige descobrir quem mais depende dela.

## 2. Decisão

O sistema novo é **uma aplicação só** (um processo), dividida em módulos com fronteiras rígidas:

- Cada tabela tem **um módulo dono**, num **schema próprio** do PostgreSQL.
- Os módulos ficam em quatro camadas — **Base** (`identidade`, `catalogo`) → **Núcleo** (`licenca`) → **Negócio** (`fiscal`, `backup`, `cobranca`, `parceiros`) → **Reação** (`comunicacao`, `auditoria`). Um módulo só chama os de camada acima, e só pelo `index.ts` deles. Para avisar quem está abaixo, publica um **evento**.
- Nenhuma consulta atravessa schemas.
- Dentro do módulo, quatro camadas: `dominio` (regra pura), `aplicacao` (casos de uso e portas), `infra` (Prisma, clientes externos, ouvintes), `http` (controllers `/v2`).
- O **dependency-cruiser** roda no CI e quebra o build em import proibido.

## 3. Alternativas consideradas

| Alternativa | Por que foi descartada |
|-------------|------------------------|
| Microsserviços | Exigiria vários bancos e cópia de dados entre serviços, e não cabe na infraestrutura de hoje (uma VPS) |
| Manter a divisão `core` / `common` / `features` do legado | Não impede o acoplamento pelo banco, que é a causa principal dos problemas |

## 4. Consequências

- **Aceitas:** camadas, eventos e outbox são conceitos novos para o time (curva de aprendizado); um pouco mais de código por caso de uso (porta + implementação).
- **Mitigações:** o backup é o **módulo modelo** documentado; as regras de fronteira são automáticas, não "combinadas".
- **Ganho:** se um módulo precisar de mais máquina (fiscal, backup), ele vira um serviço separado sem reescrever a regra.
- **Efeitos no Harness:** regra `@/rules/backend-architecture.md`; checklist da skill `code-review` §2.2.

## 5. Como reverter

As fronteiras podem ser afrouxadas trocando a configuração do dependency-cruiser, mas isso desfaz o motivo da refatoração (risco R3). Não há reversão parcial recomendada.
