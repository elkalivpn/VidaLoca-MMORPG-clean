import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CasinoController } from './casino.controller';
import { CasinoService } from './casino.service';
import { PokerController } from './poker/poker.controller';
import { PokerService } from './poker/poker.service';

@Module({
  imports: [PrismaModule],
  controllers: [CasinoController, PokerController],
  providers: [CasinoService, PokerService],
  exports: [CasinoService, PokerService],
})
export class CasinoModule {}
