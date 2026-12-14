# Backup 04 — Tarefas agendadas no pg-boss (desligadas por padrão)

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-01) |
| Lugar        | Sistema novo (`apps/api/src/modulos/backup/infra/`) |
| Fase         | 1 · Backup |
| Dependências | SPEC-03; PLAT-05 |
| Bloqueia     | SPEC-07 |
| Referência   | [acordo](../../../docs/backup/ACORDO.md) D-18, D-20; `apps/server/src/features/cron/cron.service.ts:94`, `:112`, `:197`–`:206` |

> **Revisão 1 (2026-12-01) — implementação:** sem mudança de comportamento das rotas; os pontos abaixo ficam registrados.
> - **Simulação na rotação:** em `simular`, a `RotacionarCiclos` (BKP-02) passou a escrever "REMOVERIA o ciclo X da licença Y (N objeto(s))." em vez de "removido", para o caso 5 da §10 e para o diário não dizer que apagou o que não apagou. Só texto de log.
> - **`backup:simular`:** sobe configuração, logs, banco e o `BackupModule` com um agendador que não faz nada (a simulação não pode mexer nas agendas do pg-boss). O script roda `npm run build` antes. Testado contra um banco descartável sem bucket: as 4 etapas rodam e o processo sai com código 0.
> - **Teste:** cada caso usa um agendador próprio, desligado no fim — o pg-boss guarda no processo o "trabalhador" de cada registro, e o de um caso pegaria o disparo do outro. Em produção liga/desliga só muda com o reinício da API.
> - **Fora da lista:** `testes/rotas-v2.test.ts` ganhou um agendador falso (o `BackupModule` agora pede um).

## 1. Objetivo

Dar ao módulo as rotinas de manutenção do backup que hoje vivem no `features/cron` do legado, rodando no agendador da plataforma (execução única). Elas nascem **desligadas** e só ligam na virada, quando o legado desliga as dele (SPEC-06 e SPEC-07).

## 2. Escopo

**Dentro:** registrar duas tarefas quando `BACKUP_TAREFAS_ATIVAS=true` e removê-las quando `false`; a porta `Diario` (log das tarefas) com pino; um script para rodar a rotina diária em modo simulação.

**Fora:** o aviso de retenção por e-mail (fica no legado, acordo D-20).

## 3. Arquivos afetados

| Arquivo (em `apps/api/src/modulos/backup/`) | Ação | O quê |
|---------|------|-------|
| `aplicacao/tarefas/rotina-diaria.ts` | criar | `RotinaDiariaDoBackup`: as 4 etapas em ordem, cada uma com o próprio `try/catch` |
| `infra/tarefas-agendadas.ts` | criar | Registra ou remove as tarefas no boot |
| `infra/diario-pino.ts` | criar | Implementa a porta `Diario` (SPEC-02 §6.8) |
| `backup.module.ts` | alterar | Registra os dois arquivos acima |
| `apps/api/src/simular-rotina-do-backup.ts` | criar | Roda a rotina diária com `simular: true` e sai |
| `apps/api/package.json` | alterar | Script `backup:simular` |
| `testes/tarefas-agendadas.integracao.test.ts` | criar | §10 |

## 4. Contrato da API

Nenhuma rota.

## 5. Dados e eventos

As tarefas leem e gravam as mesmas tabelas da SPEC-03 e o bucket. A agenda fica no schema `pgboss`.

## 6. Especificação técnica

### 6.1. As duas tarefas

| Nome | Cron (fuso de São Paulo) | Executa, em ordem |
|------|--------------------------|-------------------|
| `backup.fechar-envios-pendurados` | `*/10 * * * *` | `FecharEnviosPendurados` |
| `backup.rotina-diaria` | `0 1 * * *` | `VerificarIntegridade` → `RotacionarCiclos` → `AplicarRetencao` → `RemoverOrfaos` |

A ordem da rotina diária é a do legado (`cron.service.ts:197`–`:206`): a verificação vem antes de qualquer limpeza (retrato antes de apagar), e a rotação antes da retenção. Uma etapa que falha é registrada e **não** impede as seguintes (no legado cada uma tem o próprio `try/catch`).

### 6.2. Liga e desliga (`infra/tarefas-agendadas.ts`)

```ts
// "onApplicationBootstrap" roda depois de todos os módulos iniciarem (o pg-boss já está de pé).
@Injectable()
export class TarefasAgendadasDoBackup implements OnApplicationBootstrap {
  constructor(
    @Inject(AGENDADOR) private readonly agendador: Agendador,
    @Inject(CONFIGURACAO) private readonly config: Configuracao,
    private readonly rotinaDiaria: RotinaDiariaDoBackup,       // as 4 etapas em ordem
    private readonly fecharPendurados: FecharEnviosPendurados,
    @Inject(DIARIO) private readonly diario: Diario,
  ) {}

  async onApplicationBootstrap() {
    const nomes = ['backup.fechar-envios-pendurados', 'backup.rotina-diaria']
    if (!this.config.BACKUP_TAREFAS_ATIVAS) {
      // Desligadas (padrão até a virada): tira as agendas, caso tenham sido ligadas antes.
      for (const nome of nomes) await this.agendador.remover(nome)
      this.diario.info('tarefas do backup DESLIGADAS (BACKUP_TAREFAS_ATIVAS=false); o legado cuida delas')
      return
    }
    await this.agendador.registrar({ nome: nomes[0]!, cron: '*/10 * * * *', executar: () => this.fecharPendurados.executar() })
    await this.agendador.registrar({ nome: nomes[1]!, cron: '0 1 * * *', executar: () => this.rotinaDiaria.executar() })
    this.diario.info('tarefas do backup LIGADAS')
  }
}
```

- Sem bucket configurado, as tarefas que usam o bucket só registram "bucket não configurado" e terminam (como o legado: `if (!this.storage.configurado) return`).
- O aviso de log do boot diz o estado das tarefas **nos dois casos**, para o `pm2 logs` mostrar a situação sem depender da ausência de uma linha.

### 6.3. Simulação

```bash
npm run backup:simular --workspace=apps/api
```

Sobe só o módulo de backup, roda `RotinaDiariaDoBackup` com `simular: true` (nada é apagado; o diário mostra o que seria removido e o que fica) e sai. Substitui o `scripts/simular-limpeza-backup.ts` do legado (que vai embora na SPEC-08).

## 7. Decisões desta spec

1. Uma tarefa diária com as 4 etapas, e não 4 tarefas separadas: a ordem entre elas importa e o pg-boss não garante ordem entre filas diferentes.
2. Desligar remove a agenda (`remover`), em vez de só não registrar.

## 8. Ajustes em outras specs

Nenhum.

## 9. Critérios de aceite

- [x] Com `BACKUP_TAREFAS_ATIVAS=false` (padrão), nenhuma agenda do backup existe no `pgboss` depois do boot, e o log diz "DESLIGADAS"
- [x] Com `true`, as duas agendas existem com os crons da §6.1
- [x] Ligar e depois desligar remove as agendas
- [x] A rotina diária roda as 4 etapas na ordem, mesmo com uma etapa falhando no meio
- [x] `backup:simular` não apaga nada no bucket nem no banco

## 10. Casos de teste — `testes/tarefas-agendadas.integracao.test.ts`

1. Boot com `false` → zero agendas `backup.*`.
2. Boot com `true` → 2 agendas com os crons certos.
3. `true` e depois `false` → agendas removidas.
4. `executarAgora('backup.rotina-diaria')` com `RotacionarCiclos` lançando → `VerificarIntegridade` rodou antes, `AplicarRetencao` e `RemoverOrfaos` rodaram depois, e o diário tem o erro.
5. Simulação: armazenamento em memória com 3 objetos de um ciclo superado → continuam lá; o diário lista "REMOVERIA".
