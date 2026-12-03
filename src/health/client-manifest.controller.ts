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
      latestClientVersion: '0.3.0-beta.1',
      ageRating: '18+',
      apiBaseUrl: `${origin}/api`,
      wsNativeUrl: `${wsOrigin}/ws-native`,
      socketIoNamespace: '/game',
      tickRateHz: 10,
      maxSpeedUnitsPerSec: 60,
      verticalSliceZone: 'madrid_centro',
      verticalSlice: {
        zoneId: 'madrid_centro',
        mapPath: '/Game/Maps/L_MadridCentro_GranVia',
        footprintMeters: 160,
        pois: [
          {
            id: 'movidas',
            label: 'Callejón de Movidas',
            actionId: 'pelea_clandestina',
            x: -32,
            y: 0,
            z: 18,
            radius: 5,
          },
          {
            id: 'garaje',
            label: 'Garaje Clandestino',
            actionId: 'reparto',
            x: 36,
            y: 0,
            z: -22,
            radius: 7,
          },
          {
            id: 'piso_franco',
            label: 'Piso Franco',
            actionId: 'huir_calor',
            x: -28,
            y: 0,
            z: -34,
            radius: 5,
          },
          {
            id: 'comisaria',
            label: 'Perímetro Comisaría',
            actionId: 'negocio_gris',
            x: 42,
            y: 0,
            z: 30,
            radius: 8,
          },
        ],
        starterWeapons: ['Glock 19 Táctica', 'Desert Eagle Baño Oro'],
        starterVehicles: ['Sports Coupe', 'Spanish Police Cruiser'],
      },
      platforms: ['Win64', 'Mac', 'Android'],
      android: {
        packageName: 'com.nexusaiholding.vidaloca',
        minSdk: 29,
        targetSdk: 35,
        abi: 'arm64-v8a',
        graphicsApi: 'Vulkan',
        format: 'AAB',
        googlePlayUrl:
          'https://play.google.com/store/apps/details?id=com.nexusaiholding.vidaloca',
      },
      downloads: {
        portalUrl: 'https://vidaloca.nexusaiholding.com/download',
        privacyPolicyUrl: 'https://vidaloca.nexusaiholding.com/privacy',
        accountDeletionUrl:
          'https://vidaloca.nexusaiholding.com/delete-account',
        termsUrl: 'https://vidaloca.nexusaiholding.com/terms',
      },
      flagshipDistricts: [
        {
          zoneId: 'madrid_centro',
          city: 'Madrid',
          displayName: 'Gran Vía Nocturnal Rain',
          atmospherePreset: 'nocturnal_rain',
          mapPath: '/Game/Maps/L_MadridCentro_GranVia',
          pois: ['pelea_clandestina', 'reparto', 'huir_calor', 'negocio_gris'],
        },
        {
          zoneId: 'puerto_banus',
          city: 'Marbella',
          displayName: 'Puerto Banús Golden Dusk',
          atmospherePreset: 'golden_dusk',
          mapPath: '/Game/Maps/L_Marbella_PuertoBanus',
          pois: [
            'sala_privada_vip',
            'negocio_gris',
            'huir_calor',
            'networking',
          ],
        },
        {
          zoneId: 'barcelona_gotico',
          city: 'Barcelona',
          displayName: 'Barrio Gótico & Las Ramblas',
          atmospherePreset: 'midnight_haze',
          mapPath: '/Game/Maps/L_Barcelona_GoticoRamblas',
          pois: [
            'carterista',
            'pelea_clandestina',
            'reparto',
            'huir_calor',
          ],
        },
        {
          zoneId: 'ibiza_daltvila',
          city: 'Ibiza',
          displayName: 'Marina Botafoch & Dalt Vila',
          atmospherePreset: 'balearic_neon',
          mapPath: '/Game/Maps/L_Ibiza_MarinaBotafoch',
          pois: [
            'sala_privada_vip',
            'contrabando_nocturno',
            'negocio_gris',
            'huir_calor',
          ],
        },
      ],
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
