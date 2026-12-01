import { ConfigService } from '@nestjs/config';
import { ClientManifestController } from './client-manifest.controller';

describe('ClientManifestController', () => {
  it('returns default Railway UE5.5 manifest URLs when unset', () => {
    const controller = new ClientManifestController();
    const manifest = controller.getManifest();

    expect(manifest.engine).toBe('Unreal Engine 5.5');
    expect(manifest.ageRating).toBe('18+');
    expect(manifest.apiBaseUrl).toBe(
      'https://vidaloca-mmorpg-clean-production.up.railway.app/api',
    );
    expect(manifest.wsNativeUrl).toBe(
      'wss://vidaloca-mmorpg-clean-production.up.railway.app/ws-native',
    );
    expect(manifest.verticalSliceZone).toBe('madrid_centro');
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
