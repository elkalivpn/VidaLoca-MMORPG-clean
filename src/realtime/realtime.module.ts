import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { RealtimeGateway } from './realtime.gateway';
import { NativeWsBridge } from './native-ws.bridge';
import { PrismaModule } from '../prisma/prisma.module';
import { WorldModule } from '../world/world.module';

@Module({
  imports: [
    PrismaModule,
    WorldModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        secret:
          config.get<string>('NODE_ENV') === 'production'
            ? config.getOrThrow<string>('JWT_SECRET')
            : config.get<string>('JWT_SECRET'),
      }),
      inject: [ConfigService],
    }),
  ],
  providers: [RealtimeGateway, NativeWsBridge],
  exports: [RealtimeGateway, NativeWsBridge],
})
export class RealtimeModule {}
