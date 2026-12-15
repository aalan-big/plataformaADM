// ============================================================================
// Módulo legado-erp: atende as rotas ANTIGAS (/erp/*, /backups...) com os casos
// de uso dos módulos novos, respondendo exatamente como o legado. Nasce com o
// backup (BKP-05); o fiscal entra na FIS-13. Cada fase acrescenta os controllers do seu assunto.
// Ninguém importa este módulo além do app.module.ts (regra de fronteira 6).
// ============================================================================
import { Module } from '@nestjs/common'
import { BackupModule } from '../backup'
import { FiscalModule } from '../fiscal'
import { BackupsLegadoController } from './backup/backups-legado.controller'
import { ErpBackupLegadoController } from './backup/erp-backup-legado.controller'
import { ArquivoLegadoController } from './fiscal/arquivo-legado.controller'
import { ConfigLegadoController } from './fiscal/config-legado.controller'
import { NaoSuportadoLegadoController } from './fiscal/nao-suportado-legado.controller'
import { NfeLegadoController } from './fiscal/nfe-legado.controller'

@Module({
  imports: [
    BackupModule, // traz os casos de uso e o guard que o index.ts do backup exporta
    FiscalModule, // traz os casos de uso da ponte e o guard do fiscal (FIS-13)
  ],
  controllers: [
    ErpBackupLegadoController, BackupsLegadoController,
    // Fiscal (FIS-13): as rotas antigas /erp/fiscal/*.
    NfeLegadoController, ConfigLegadoController, NaoSuportadoLegadoController, ArquivoLegadoController,
  ],
})
export class LegadoErpModule {}
