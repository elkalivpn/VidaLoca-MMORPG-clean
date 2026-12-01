import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { ClientManifestController } from './client-manifest.controller';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [HealthController, ClientManifestController],
})
export class HealthModule {}
