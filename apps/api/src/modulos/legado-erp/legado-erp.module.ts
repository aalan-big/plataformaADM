// ============================================================================
// Módulo legado-erp: atende as rotas ANTIGAS (/erp/*, /backups...) com os casos
// de uso dos módulos novos, respondendo exatamente como o legado. Nasce com o
// backup (BKP-05); cada fase acrescenta os controllers do seu assunto.
// Ninguém importa este módulo além do app.module.ts (regra de fronteira 6).
// ============================================================================
import { Module } from '@nestjs/common'
import { BackupModule } from '../backup'
import { BackupsLegadoController } from './backup/backups-legado.controller'
import { ErpBackupLegadoController } from './backup/erp-backup-legado.controller'

@Module({
  imports: [BackupModule], // traz os casos de uso e o guard que o index.ts do backup exporta
  controllers: [ErpBackupLegadoController, BackupsLegadoController],
})
export class LegadoErpModule {}
