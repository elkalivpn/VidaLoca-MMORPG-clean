import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { SecurityModule } from '../security/security.module';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { PayPalApiClient } from './paypal-api.client';

@Module({
  imports: [PrismaModule, SecurityModule],
  controllers: [PaymentsController],
  providers: [PaymentsService, PayPalApiClient],
  exports: [PaymentsService],
})
export class PaymentsModule {}
