import { Global, Module } from '@nestjs/common'
import { NotabigService } from './notabig.service'

@Global()
@Module({
  providers: [NotabigService],
  exports:   [NotabigService],
})
export class NotabigModule {}
