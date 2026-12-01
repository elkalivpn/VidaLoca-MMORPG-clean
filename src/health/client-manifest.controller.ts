import { Controller, Get, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ZONES } from '../common/constants/zones';

@Controller('client')
export class ClientManifestController {
  constructor(@Optional() private readonly configService?: ConfigService) {}

  @Get('manifest')
  getManifest() {
    const apiUrl = this.configService?.get<string>('API_PUBLIC_URL')?.trim();
    const railwayDomain = this.configService
      ?.get<string>('RAILWAY_PUBLIC_DOMAIN')
      ?.trim();
    const rawOrigin =
      apiUrl ||
      (railwayDomain ? `https://${railwayDomain}` : '') ||
      'https://vidaloca-mmorpg-clean-production.up.railway.app';
    const origin = rawOrigin.replace(/\/+$/, '').replace(/\/api$/, '');
    const wsOrigin = origin.replace(/^http/, 'ws');

    return {
      engine: 'Unreal Engine 5.5',
      minClientVersion: '0.1.0',
      latestClientVersion: '0.1.0-alpha.1',
      ageRating: '18+',
      apiBaseUrl: `${origin}/api`,
      wsNativeUrl: `${wsOrigin}/ws-native`,
      socketIoNamespace: '/game',
      tickRateHz: 10,
      maxSpeedUnitsPerSec: 60,
      verticalSliceZone: 'madrid_centro',
      platforms: ['Win64', 'Mac'],
      supportedZonesCount: ZONES.length,
      features: {
        lumenRequired: true,
        naniteEnabled: true,
        metaHumanCharacters: true,
        chaosVehicles: true,
      },
    };
  }
}
