// ============================================================================
// Sobe o SISTEMA NOVO com o legado-erp para os testes das rotas antigas (BKP-05):
// plataforma de verdade (banco, pipe, filtro, guard global) + LegadoErpModule,
// com as chaves de teste do contrato e o bucket apontando para o S3 falso.
// ============================================================================
import '../../../../testes/contrato/chaves-de-teste' // as mesmas chaves que assinam os tokens dos cenários
import { Global, Module, type INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { Writable } from 'node:stream'
import { chavesDeTeste, SEGREDO_DO_ADMIN_DE_TESTE } from '../../../../testes/contrato/chaves-de-teste'
import { AGENDADOR } from '../../../plataforma/agendador/agendador'
import { BancoModule } from '../../../plataforma/banco/banco.module'
import { CONFIGURACAO } from '../../../plataforma/config/configuracao'
import { HttpModule } from '../../../plataforma/http/http.module'
import { LOGGER, criarLogger } from '../../../plataforma/logs/logger'
import { conferirRotasNoBoot } from '../../../plataforma/seguranca/conferir-rotas-no-boot'
import { SegurancaModule } from '../../../plataforma/seguranca/seguranca.module'
import { LegadoErpModule } from '../legado-erp.module'
import type { ArmazenamentoFalso } from './contrato/backup/armazenamento-falso'
import { BUCKET_DE_TESTE, subirServidorS3Falso } from './contrato/backup/servidor-s3-falso'

export async function subirAdaptador(opcoes: { urlDoBanco: string; bucket: ArmazenamentoFalso }): Promise<{ app: INestApplication; url: string; fechar: () => Promise<void> }> {
  const s3 = await subirServidorS3Falso(opcoes.bucket)

  // A configuração que a plataforma leria do .env. O bucket "existe" enquanto o
  // ArmazenamentoFalso estiver configurado (um cenário desliga para testar BACKUP_NAO_CONFIGURADO).
  const configuracao = {
    NODE_ENV: 'test',
    DATABASE_URL: opcoes.urlDoBanco,
    JWT_SECRET: SEGREDO_DO_ADMIN_DE_TESTE,
    licencaChavePublicaPem: chavesDeTeste.publicKey,
    ERP_VERSAO_MINIMA: undefined,
    LOG_NIVEL: 'fatal',
    get BACKUP_S3_BUCKET() { return opcoes.bucket.configurado ? BUCKET_DE_TESTE : undefined },
    BACKUP_S3_ACCESS_KEY_ID: 'chave-falsa',
    BACKUP_S3_SECRET_ACCESS_KEY: 'segredo-falso',
    BACKUP_S3_ENDPOINT: s3.endpoint,
    BACKUP_S3_REGION: 'auto',
    BACKUP_S3_PATH_STYLE: undefined,
    BACKUP_LIMITE_DIARIO: 4,
    BACKUP_TAREFAS_ATIVAS: false,
  }

  @Global()
  @Module({
    providers: [
      { provide: CONFIGURACAO, useValue: configuracao },
      { provide: LOGGER, useValue: criarLogger({ LOG_NIVEL: 'fatal' }, new Writable({ write(_p, _c, fim) { fim() } })) },
      // Agendador que não faz nada: as tarefas do backup não interessam a estes testes.
      { provide: AGENDADOR, useValue: { registrar: async () => {}, remover: async () => {} } },
    ],
    exports: [CONFIGURACAO, LOGGER, AGENDADOR],
  })
  class BaseDoAdaptador {}

  const modulo = await Test.createTestingModule({ imports: [BaseDoAdaptador, BancoModule, HttpModule, SegurancaModule, LegadoErpModule] }).compile()
  const app = modulo.createNestApplication({ logger: false })
  // Como no main.ts: confia no X-Forwarded-For só quando quem conecta é a própria máquina.
  app.getHttpAdapter().getInstance().set('trust proxy', 'loopback')
  await app.listen(0)
  conferirRotasNoBoot(app) // como no main.ts: rota sem dono declarado derruba o teste
  return {
    app,
    url: await app.getUrl(),
    fechar: async () => {
      await app.close()
      await s3.fechar()
    },
  }
}
