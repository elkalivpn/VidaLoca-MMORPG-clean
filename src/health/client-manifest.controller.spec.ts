import { ConfigService } from '@nestjs/config';
import { ClientManifestController } from './client-manifest.controller';

describe('ClientManifestController', () => {
  it('returns default Lightsail UE5.5 manifest URLs when unset', () => {
    const controller = new ClientManifestController();
    const manifest = controller.getManifest();

    expect(manifest.engine).toBe('Unreal Engine 5.5');
    expect(manifest.ageRating).toBe('18+');
    expect(manifest.apiBaseUrl).toBe(
      'https://vidaloca-backend.t6p16811x7vfm.eu-west-1.cs.amazonlightsail.com/api',
    );
    expect(manifest.wsNativeUrl).toBe(
      'wss://vidaloca-backend.t6p16811x7vfm.eu-west-1.cs.amazonlightsail.com/ws-native',
    );
    expect(manifest.verticalSliceZone).toBe('madrid_centro');
    expect(manifest.verticalSlice.zoneId).toBe('madrid_centro');
    expect(manifest.verticalSlice.mapPath).toBe(
      '/Game/Maps/L_MadridCentro_GranVia',
    );
    expect(manifest.verticalSlice.pois.map((poi) => poi.id)).toEqual([
      'movidas',
      'garaje',
      'piso_franco',
      'comisaria',
    ]);
    expect(manifest.verticalSlice.starterWeapons).toEqual([
      'Glock 19 Táctica',
      'Desert Eagle Baño Oro',
    ]);
    expect(manifest.verticalSlice.starterVehicles).toEqual([
      'Sports Coupe',
      'Spanish Police Cruiser',
    ]);
    expect(manifest.latestClientVersion).toBe('0.3.0-beta.1');
    expect(manifest.platforms).toEqual(['Win64', 'Mac', 'Android']);
    expect(manifest.android.packageName).toBe('com.nexusaiholding.vidaloca');
    expect(manifest.android.targetSdk).toBe(35);
    expect(manifest.downloads.accountDeletionUrl).toBe(
      'https://vidaloca.nexusaiholding.com/delete-account',
    );
    expect(manifest.flagshipDistricts.map((d) => d.zoneId)).toEqual([
      'madrid_centro',
      'puerto_banus',
      'barcelona_gotico',
      'ibiza_daltvila',
    ]);
    expect(manifest.supportedZonesCount).toBeGreaterThan(0);
  });

  it('uses API_PUBLIC_URL override and strips trailing /api', () => {
    const configMock = {
      get: jest.fn((key: string) =>
        key === 'API_PUBLIC_URL'
          ? 'https://api.vidaloca.nexusaiholding.com/api/'
          : undefined,
      ),
    } as unknown as ConfigService;
    const controller = new ClientManifestController(configMock);
    const manifest = controller.getManifest();

    expect(manifest.apiBaseUrl).toBe(
      'https://api.vidaloca.nexusaiholding.com/api',
    );
    expect(manifest.wsNativeUrl).toBe(
      'wss://api.vidaloca.nexusaiholding.com/ws-native',
    );
  });
});
