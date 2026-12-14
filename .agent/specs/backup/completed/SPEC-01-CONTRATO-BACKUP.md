# Backup 01 — Gravações de contrato das 7 rotas antigas

| Campo        | Valor |
|--------------|-------|
| Status       | Concluída (2026-12-02) |
| Lugar        | Sistema novo (testes em `apps/api/src/modulos/legado-erp/testes/contrato/backup/`) |
| Fase         | 1 · Backup |
| Dependências | PLAT-07 (gravador); **LIC-05 no `main`** ([acordo](../../../docs/backup/ACORDO.md) P-02) |
| Bloqueia     | SPEC-05 |
| Referência   | [acordo](../../../docs/backup/ACORDO.md) D-09, D-16, D-17, §4; skill `strangler` §2; risco R1 |

> **Revisão 1 (2026-12-02) — LIC-05 da `develop` (decisão do usuário):** a dependência "LIC-05 no `main`" foi trocada por "LIC-05 na `develop`" (PR #3, integrado em 01/12). O usuário escolheu gravar a partir da `develop` (opção A), porque é o legado que vai para produção. Se a LIC-05 mudar antes de chegar ao `main`, as gravações são refeitas com aprovação do usuário.

> **Revisão 2 (2026-12-02) — implementação:**
> - **Banco próprio:** cada arquivo de contrato cria um banco só dele (`banco-do-contrato.ts`, fora da lista), porque `GET /backups` lista todas as licenças e o banco descartável comum recebe licenças de outros testes ao mesmo tempo. Os cenários do painel rodam primeiro. O banco é apagado no fim.
> - **Prisma do legado:** o teste cria o cliente Prisma que o legado usa (o legado reaproveita `globalThis.prisma`) para fechar o pool de conexões antes de apagar o banco.
> - **E-mail:** o teste põe uma chave falsa do Resend no ambiente (a mesma dos testes do legado): o legado cria o cliente de e-mail só de carregar o guard do ERP. Nenhum cenário envia e-mail.
> - **Ids e datas:** ids fixos por cenário (as gravações não mudam entre execuções); as datas "de hoje" são semeadas a segundos de agora, e um ciclo antigo fixo (`2020-01-06`) é usado onde o texto da resposta mostraria o ciclo anterior.
> - **Coringas:** na gravação, o ciclo corrente vira `<ciclo-corrente>` em qualquer texto (inclusive dentro de mensagens e chaves) e `horasDesdeUltimo` vira `<numero>`.
> - O armazenamento falso tem, por enquanto, só os métodos do `StorageService` do legado; os da porta do sistema novo entram com a BKP-05.

> **Revisão 4 (2026-12-09) — conferência depois da PLAT-12:** com o Nest 11.2.12 e o Zod 4.6.7, `legado-confere` e `adaptador-confere` passaram com as 50 gravações. Nenhuma foi refeita.
>
> **Revisão 3 (2026-12-02) — depois da PLAT-12:** a PLAT-12 (Zod e Nest novos, a partir de 2026-12-09) pode mudar o texto das mensagens do Zod que saem em `detalhes` nos 400 (`BACKUP_DADOS_INVALIDOS`). As gravações serão **conferidas de novo** depois dela; só as que mudarem são refeitas, com aprovação do usuário (PLAT-12 §4). Esse texto **não** vira coringa. A LIC-05 **em produção** continua obrigatória para a virada (BKP-07).

> **Revisão 4 (2026-12-03) — semeadura perto da meia-noite:** os envios "de hoje" passaram a ser semeados por `hojeHa()` (`semear.ts`): N segundos antes de "agora" ou de "meia-noite de São Paulo + 10 minutos", o que for mais tarde. Antes, uma suíte rodada no primeiro minuto do dia semeava envios no dia anterior e cenários como U20 e S1 falhavam sem bug. A confirmação semeada passou a ser 1 s depois da emissão (era 60 s, no futuro). O relógio continua real (decisão §7.2) e nenhuma gravação mudou. Resta uma janela: uma execução que **atravessa** a meia-noite durante a suíte.

## 1. Objetivo

Gravar o que o legado (com a LIC-05) responde em cada situação que o ERP e o painel conhecem, nas 7 rotas antigas do backup. Essas gravações são o **gabarito**: a SPEC-05 só termina quando o adaptador responder igual a todas elas.

## 2. Escopo

**Dentro:** cenários das 7 rotas (§6.2); armazenamento falso; semeadura de dados fictícios; os arquivos JSON gravados; o teste que confere o legado contra as gravações.

**Fora:** o adaptador (SPEC-05); rotas de outros assuntos.

## 3. Arquivos afetados

| Arquivo | Ação | O quê |
|---------|------|-------|
| `apps/api/src/modulos/legado-erp/testes/contrato/backup/cenarios.ts` | criar | A lista de cenários (§6.2) |
| `apps/api/src/modulos/legado-erp/testes/contrato/backup/semear.ts` | criar | Cria cliente, plano, licença e linhas de `backups` fictícias |
| `apps/api/src/modulos/legado-erp/testes/contrato/backup/armazenamento-falso.ts` | criar | Substitui o `StorageService` do legado e serve também ao sistema novo (SPEC-05) |
| `apps/api/src/modulos/legado-erp/testes/contrato/backup/*.json` | criar (gerados) | Uma gravação por cenário |
| `apps/api/src/modulos/legado-erp/testes/contrato/backup/legado-confere.integracao.test.ts` | criar | Roda os cenários contra o legado e compara com os JSON |

## 4. Contrato da API

Rotas gravadas (formato do legado, acordo F3):

| Rota | Segurança no legado |
|------|---------------------|
| `POST /erp/backup/url-upload` | Token RS256 da licença (guard com revogação, LIC-05) |
| `POST /erp/backup/confirmar` | Idem |
| `GET /erp/backup/status` | Idem |
| `POST /erp/backup/url-download` | Idem |
| `GET /backups` | Token do admin (HS256) |
| `GET /backups/:licencaId/eventos` | Idem |
| `POST /backups/:licencaId/url-download` | Idem |

## 5. Dados e eventos

Banco descartável da PLAT-02 (schema do legado). Dados fictícios: e-mails `@example.com`, CNPJ `00.000.000/0001-91`, HWIDs `HWID-SERVIDOR-1`, `HWID-CAIXA-2`, `codigoConteudo` com 64 caracteres hexadecimais inventados.

## 6. Especificação técnica

### 6.1. Armazenamento falso

```ts
// Faz o papel do bucket R2 sem internet. Guarda "objetos" num Map: chave → tamanho.
// Serve aos dois lados (legado e sistema novo), para a comparação ser justa.
export class ArmazenamentoFalso {
  readonly objetos = new Map<string, number>()
  configurado = true                                     // um cenário liga/desliga para testar BACKUP_NAO_CONFIGURADO

  async gerarUrlUpload({ chave }: { chave: string; tamanhoBytes: number }) {
    return { url: `https://r2.example.com/${chave}?assinatura=teste`, expiraEm: new Date(Date.now() + 30 * 60_000) }
  }
  async gerarUrlDownload(chave: string) {
    return { url: `https://r2.example.com/${chave}?download=teste`, expiraEm: new Date(Date.now() + 5 * 60_000) }
  }
  async conferirObjeto(chave: string) {
    const tamanho = this.objetos.get(chave)
    return tamanho === undefined ? null : { tamanhoBytes: tamanho }
  }
  // listarPastas, removerChaves e removerPrefixo existem para as tarefas (SPEC-04) e operam sobre o Map.
}
```

No legado, ele entra no lugar do `StorageService` (mesmos nomes de método). Para o caso "não configurado", o falso lança a mesma `ServiceUnavailableException({ codigo: 'BACKUP_NAO_CONFIGURADO', message: 'Backup em nuvem não está configurado neste servidor.' })` do legado.

### 6.2. Cenários

Cada linha vira um arquivo `<rota>.<cenario>.json`. "Servidor" = licença ativa com `hwidServidor = HWID-SERVIDOR-1`, token do ERP com esse hwid.

**`POST /erp/backup/url-upload`**

| # | Cenário | Esperado no legado |
|---|---------|--------------------|
| U1 | Primeiro full do ciclo | 201 `acao: ENVIAR`, `sequencia: 0` |
| U2 | Fragmento com full confirmado | 201 `ENVIAR`, `sequencia: 1` |
| U3 | `codigoConteudo` igual ao do último confirmado | 201 `PULAR` |
| U4 | Outra linha `EMITIDO` há 5 min | 201 `AGUARDANDO_OUTRO_TERMINAL` |
| U5 | `tamanhoBytes: 10` | 400 `BACKUP_DADOS_INVALIDOS` com `detalhes` |
| U6 | Licença inexistente no token | 404 `BACKUP_LICENCA_NAO_ENCONTRADA` |
| U7 | Token sem hwid | 403 `BACKUP_HWID_AUSENTE` |
| U8 | `hwid` do corpo diferente do token | 403 `BACKUP_HWID_DIVERGENTE` |
| U9 | Token de `HWID-CAIXA-2` (não é o servidor) | 403 `BACKUP_MAQUINA_REVOGADA` |
| U10 | Licença com `hwidServidor` vazio | 201 `ENVIAR` (e o servidor é gravado: conferido na SPEC-05) |
| U11 | Licença `SUSPENSA` | 403 `BACKUP_PLANO_INATIVO`, mensagem "Licença suspensa — …" |
| U12 | Licença ativa com `dataVencimento` no passado | 403 `BACKUP_PLANO_INATIVO`, mensagem de vencida |
| U13 | Trial com full confirmado | 403 `BACKUP_TRIAL_LIMITE` |
| U14 | Trial sem full mandando fragmento | 403 `BACKUP_TRIAL_LIMITE` |
| U15 | `ciclo` diferente do corrente | 409 `BACKUP_CICLO_DIVERGENTE` |
| U16 | Fragmento sem full no ciclo | 409 `BACKUP_FULL_OBRIGATORIO` |
| U17 | Full com full já confirmado | 409 `BACKUP_FULL_JA_EXISTE` |
| U18 | Full automático com menos da metade do anterior | 409 `BACKUP_TAMANHO_SUSPEITO` |
| U19 | Full **manual** com menos da metade | 201 `ENVIAR` |
| U20 | 4 envios hoje | 429 `BACKUP_LIMITE_DIARIO` |
| U21 | Sem token | 401 "Token de licença não fornecido." |
| U22 | Token de máquina em `licencas_hwids_revogados` | 401 `LICENCA_HWID_REVOGADO` |
| U23 | Bucket não configurado | 503 `BACKUP_NAO_CONFIGURADO` |

**`POST /erp/backup/confirmar`** (sucesso é 201, padrão do Nest para `POST`): C1 `ok: true` com objeto no bucket do tamanho certo → `confirmado: true`; C2 `ok: false` → `{ confirmado: false, motivo: "Falha registrada." }`; C3 `uploadId` de outra licença → 404 `BACKUP_NAO_ENCONTRADO`; C4 objeto ausente → 409 `BACKUP_ARQUIVO_AUSENTE`; C5 tamanho diferente → 409 `BACKUP_TAMANHO_DIVERGENTE`; C6 `uploadId` que não é UUID → 400 `BACKUP_DADOS_INVALIDOS`.

**`GET /erp/backup/status`**: S1 servidor com full e 2 fragmentos e histórico; S2 trial sem full (`planoPermiteBackup: true`); S3 trial com full (`codigoBloqueio: TRIAL_BACKUP_USADO`); S4 licença vencida (`LICENCA_VENCIDA`); S5 envio em andamento (`envioEmAndamento` preenchido); S6 máquina que não é o servidor → 403; S7 licença sem servidor (assume e responde 200).

**`POST /erp/backup/url-download`** (sucesso 201): D1 corrente completa (full + 2 fragmentos); D2 elo 2 ausente do bucket (`indisponiveis: [2]`, corrente cortada); D3 nenhum backup no ciclo → 404 `BACKUP_INEXISTENTE`; D4 só fragmentos → 409 `BACKUP_CORRENTE_SEM_FULL`; D5 full ausente do bucket → 404 `BACKUP_INEXISTENTE` ("não está mais disponível"); D6 licença suspensa → 403; D7 trial com full → 201 (download do trial é liberado).

**Painel**: P1 `GET /backups` com 4 licenças (uma em dia, uma atrasada, uma que nunca enviou, um trial); P2 `GET /backups/:id/eventos`; P3 eventos de licença inexistente → 404 sem `codigo`; P4 `POST url-download` do full (201); P5 `sequencia: 7` inexistente → 404 sem `codigo`; P6 objeto ausente → 404; P7 sem token → 401 "Token não fornecido.".

### 6.3. Campos variáveis

Além dos coringas automáticos (UUID, data ISO, URL), os cenários marcam `<ciclo-corrente>` em `ciclo`, `cicloCorrente` e dentro de `chave`, e `<numero>` em `horasDesdeUltimo` (depende do relógio). Nada mais é coringa: mensagens e códigos são comparados literalmente.

### 6.4. Rodar

```bash
# Grava (só quando o comportamento do legado mudar de propósito, com aprovação do usuário)
GRAVAR_CONTRATOS=1 npx vitest run --project integracao src/modulos/legado-erp/testes/contrato/backup
```
```bash
# Confere o legado contra as gravações (roda no CI enquanto o legado existir)
npx vitest run --project integracao src/modulos/legado-erp/testes/contrato/backup/legado-confere.integracao.test.ts
```

## 7. Decisões desta spec

0. O legado não usa `@HttpCode`: todo `POST` bem-sucedido responde **201** (padrão do Nest), inclusive `PULAR` e `confirmado: false`. O adaptador tem de repetir isso.
1. As gravações ficam dentro de `legado-erp/testes/` (skill `strangler` §2.2), mesmo sendo escritas na série do backup.
2. O relógio não é congelado: os cenários semeiam datas relativas a "agora", e o ciclo vira coringa.
3. Os cenários cobrem **todos** os códigos de erro do [acordo](../../../docs/backup/ACORDO.md) §4.3 que as rotas antigas podem devolver.

## 8. Ajustes em outras specs

Nenhum.

## 9. Critérios de aceite

- [x] 23 + 6 + 7 + 7 + 7 = **50** arquivos JSON gravados, um por cenário
- [x] Nenhum JSON contém token, chave privada ou dado real (`grep` por `eyJ` e `BEGIN`)
- [x] `legado-confere.integracao.test.ts` passa contra o legado (com a LIC-05)
- [x] Rodar duas vezes seguidas sem `GRAVAR_CONTRATOS` não muda nenhum arquivo

## 10. Casos de teste

Um caso por cenário da §6.2 em `legado-confere.integracao.test.ts`: "legado responde igual à gravação `<arquivo>`". O mesmo conjunto é reutilizado pela SPEC-05 contra o adaptador.
