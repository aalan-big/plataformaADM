# Plataforma 05 — Agendador de tarefas (pg-boss)

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-01) |
| Lugar        | Sistema novo (`apps/api`) |
| Fase         | 0 · Fundação — bloco 1 |
| Dependências | PLAT-02 |
| Bloqueia     | backup SPEC-04 |
| Referência   | [acordo](../../../docs/plataforma/ACORDO.md) D-18, D-19; fato F10; regra `backend-architecture` §5 |

> **Revisão 1 (2026-12-01) — implementação:**
> - `pg-boss` **12.18.2** em vez de 12.38.2, **decisão do usuário**: a 12.38.2 exige o `pg` 8.23.1 e faria o npm subir 4 pacotes internos do driver que o legado usa em produção. A 12.18.2 aceita o `pg` 8.20.0 do legado e tem a mesma API usada aqui.
> - `TarefaAgendada` ganhou `limiteEmSegundos` (padrão 1 hora): o pg-boss dá só 15 minutos por trabalho, e a rotina diária do backup pode passar disso.
> - `retryLimit: 0` vai na fila e na agenda. O `AgendadorModule` entrega a mesma instância por `AGENDADOR` (`useExisting`).
> - Caso de teste 6 (remover) acrescentado; o teste 5 confere só as tabelas do pg-boss no `public`, porque outros arquivos de teste criam tabelas no mesmo banco em paralelo.
> - Correção na PLAT-02 encontrada aqui: erros de conexão do `pg` sem quem escute derrubavam o processo (ver a revisão 2 dela).

## 1. Objetivo

Dar aos módulos um jeito de agendar tarefas ("todo dia à 01:00", "a cada 10 minutos") que rodam **uma vez por horário**, mesmo com dois processos da API no ar, e que nunca derrubam a API quando falham.

## 2. Escopo

**Dentro:** `Agendador` sobre o pg-boss 12; registro e remoção de tarefas no boot; parada no desligamento; log de início, fim e falha de cada execução.

**Fora:** filas de eventos, outbox e ouvintes (D-19, fase 2).

## 3. Arquivos afetados

| Arquivo | Ação | O quê |
|---------|------|-------|
| `apps/api/package.json` | alterar | `pg-boss` 12.38.2 |
| `apps/api/src/plataforma/agendador/agendador.ts` | criar | Porta `Agendador`, tipo `TarefaAgendada` e implementação `AgendadorPgBoss` |
| `apps/api/src/plataforma/agendador/agendador.module.ts` | criar | Módulo global; liga e desliga o pg-boss |
| `apps/api/src/app.module.ts` | alterar | Importa `AgendadorModule` |
| `apps/api/src/plataforma/agendador/testes/agendador.integracao.test.ts` | criar | §10 |

## 4. Contrato da API

Nenhuma rota.

## 5. Dados e eventos

O pg-boss cria e mantém o próprio schema **`pgboss`** no mesmo banco (tabelas de filas, agendas e trabalhos). Nenhuma tabela do `public` é tocada. O `prisma db push` do legado só olha o schema `public`, então não apaga o `pgboss`.

## 6. Especificação técnica

### 6.1. Porta e tipo

```ts
// Uma tarefa agendada: um nome único, quando roda (cron) e o que faz.
export interface TarefaAgendada {
  nome: string                      // ex.: 'backup.rotacionar-ciclos' (prefixo do módulo, evita colisão)
  cron: string                      // ex.: '0 1 * * *' = todo dia à 01:00
  executar: () => Promise<void>     // o trabalho; normalmente chama um caso de uso do módulo
}

// O módulo registra as tarefas dele por esta interface, sem saber que existe pg-boss.
export interface Agendador {
  registrar(tarefa: TarefaAgendada): Promise<void>
  // Tira a agenda do banco. Sem isto, uma tarefa desligada continuaria agendada no pg-boss
  // (a agenda fica gravada no schema pgboss) e os trabalhos se acumulariam na fila sem ninguém executar.
  remover(nome: string): Promise<void>
}
export const AGENDADOR = Symbol('Agendador')
```

### 6.2. Implementação (`AgendadorPgBoss`)

```ts
import { PgBoss } from 'pg-boss'   // pacote só-ESM; funciona no nosso CommonJS (acordo F10)

@Injectable()
export class AgendadorPgBoss implements Agendador, OnModuleInit, OnModuleDestroy {
  private readonly boss: PgBoss

  constructor(@Inject(CONFIGURACAO) config: Configuracao, @Inject(LOGGER) private readonly logger: Logger) {
    // schema 'pgboss' separado do 'public' do legado.
    this.boss = new PgBoss({ connectionString: config.DATABASE_URL, schema: 'pgboss' })
  }

  async onModuleInit() {
    await this.boss.start()          // cria o schema na primeira vez e começa a vigiar as agendas
  }

  async registrar(tarefa: TarefaAgendada) {
    await this.boss.createQueue(tarefa.nome)
    // schedule = "a cada vez que o cron bater, ponha UM trabalho na fila". O pg-boss garante
    // um trabalho por horário, mesmo com vários processos (usa travas do próprio PostgreSQL).
    await this.boss.schedule(tarefa.nome, tarefa.cron, null, { tz: 'America/Sao_Paulo', retryLimit: 0 })
    // work = quem pega o trabalho da fila e executa. Só um processo pega cada trabalho.
    await this.boss.work(tarefa.nome, async () => {
      const inicio = Date.now()
      this.logger.info({ tarefa: tarefa.nome }, 'tarefa começou')
      try {
        await tarefa.executar()
        this.logger.info({ tarefa: tarefa.nome, duracaoMs: Date.now() - inicio }, 'tarefa terminou')
      } catch (erro) {
        // Falha registrada e engolida: a API continua no ar e o próximo horário roda normal.
        this.logger.error({ tarefa: tarefa.nome, err: erro }, 'tarefa falhou')
      }
    })
  }

  async remover(nome: string) {
    await this.boss.unschedule(nome)   // se não havia agenda, não faz nada
  }

  async onModuleDestroy() {
    await this.boss.stop({ graceful: true, timeout: 30_000 })   // espera o trabalho em curso terminar
  }
}
```

- `retryLimit: 0`: tarefa que falha **não** é repetida automaticamente (igual ao `@Cron` do legado; D-18). O erro é engolido dentro do `work` para o pg-boss marcar o trabalho como concluído.
- `registrar()` é chamado pelos módulos no `onApplicationBootstrap` deles (depois de o pg-boss ter iniciado no `onModuleInit` da plataforma).
- Nomes de API do pg-boss 12 (`createQueue`, `schedule`, `unschedule`, `work`, `stop`): conferir na implementação contra a documentação da versão fixada (`node_modules/pg-boss/README.md`) antes de escrever o código.

### 6.3. Testes sem relógio real

O teste de integração não espera o cron bater. Ele usa um método só para teste, `executarAgora(nome)`, que faz `boss.send(nome)` e espera o trabalho terminar. Esse método fica na classe `AgendadorPgBoss` (não na interface).

## 7. Decisões desta spec

1. Fuso `America/Sao_Paulo` fixo para todas as agendas: as regras do projeto (ciclo, limite diário) já são no fuso de São Paulo.
2. Nome da tarefa com o prefixo do módulo (`backup.`), para dois módulos nunca disputarem a mesma fila.

## 8. Ajustes em outras specs

Nenhum.

## 9. Critérios de aceite

- [x] No primeiro boot, o schema `pgboss` é criado; nada muda no `public`
- [x] Uma tarefa registrada por dois `AgendadorPgBoss` (simulando dois processos) roda **uma** vez por disparo
- [x] Tarefa que lança erro: o log tem `tarefa falhou`, a API continua de pé e o próximo disparo roda
- [x] `remover(nome)` apaga a agenda do banco
- [x] No desligamento, o pg-boss para sem deixar conexão aberta (o Vitest termina sem "handle aberto")

## 10. Casos de teste — `agendador/testes/agendador.integracao.test.ts`

1. `registrar` + `executarAgora` → `executar` chamado uma vez.
2. Dois agendadores sobre o mesmo banco registram a mesma tarefa; `executarAgora` uma vez → `executar` chamado **uma** vez no total.
3. `executar` lança → log de falha; um segundo `executarAgora` roda de novo normalmente.
4. Depois de `onModuleDestroy`, nenhuma conexão do pg-boss fica aberta (consulta em `pg_stat_activity`).
5. O schema `pgboss` existe e o `public` não ganhou tabela nenhuma.
6. `registrar` e depois `remover` → a agenda some da tabela de agendas do pg-boss; `remover` de um nome que não existe não lança.
