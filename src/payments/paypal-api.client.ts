import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type PayPalEnvironmentMode = 'SANDBOX' | 'PRODUCTION';

export interface PayPalLink {
  href: string;
  rel: string;
  method?: string;
}

export interface PayPalCaptureRecord {
  id: string;
  status: string;
  amount?: {
    currency_code?: string;
    value?: string;
  };
  custom_id?: string;
  supplementary_data?: {
    related_ids?: {
      order_id?: string;
    };
  };
}

export interface PayPalOrderResponse {
  id: string;
  status: string;
  links?: PayPalLink[];
  payer?: {
    email_address?: string;
    payer_id?: string;
  };
  purchase_units?: Array<{
    reference_id?: string;
    custom_id?: string;
    amount?: {
      currency_code?: string;
      value?: string;
    };
    payments?: {
      captures?: PayPalCaptureRecord[];
    };
  }>;
}

interface PayPalTokenCache {
  accessToken: string;
  expiresAtMs: number;
  environment: PayPalEnvironmentMode;
}

interface PayPalApiErrorBody {
  name?: string;
  message?: string;
  details?: Array<{ issue?: string; description?: string }>;
}

@Injectable()
export class PayPalApiClient {
  private readonly logger = new Logger(PayPalApiClient.name);
  private tokenCache: PayPalTokenCache | null = null;

  constructor(private readonly configService: ConfigService) {}

  getEnvironment(): PayPalEnvironmentMode {
    const raw = (
      this.configService.get<string>('PAYPAL_ENVIRONMENT') ?? 'SANDBOX'
    )
      .trim()
      .toUpperCase();
    return raw === 'PRODUCTION' || raw === 'LIVE' ? 'PRODUCTION' : 'SANDBOX';
  }

  getBaseUrl(): string {
    return this.getEnvironment() === 'PRODUCTION'
      ? 'https://api-m.paypal.com'
      : 'https://api-m.sandbox.paypal.com';
  }

  private getClientId(): string {
    return (this.configService.get<string>('PAYPAL_CLIENT_ID') ?? '').trim();
  }

  private getClientSecret(): string {
    return (
      this.configService.get<string>('PAYPAL_CLIENT_SECRET') ?? ''
    ).trim();
  }

  private getWebhookId(): string {
    return (this.configService.get<string>('PAYPAL_WEBHOOK_ID') ?? '').trim();
  }

  isConfigured(): boolean {
    return Boolean(this.getClientId() && this.getClientSecret());
  }

  isWebhookConfigured(): boolean {
    return Boolean(this.isConfigured() && this.getWebhookId());
  }

  private async getAccessToken(forceRefresh = false): Promise<string> {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException(
        'PayPal no está configurado en el servidor (faltan PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET).',
      );
    }

    const env = this.getEnvironment();
    if (
      !forceRefresh &&
      this.tokenCache &&
      this.tokenCache.environment === env &&
      Date.now() < this.tokenCache.expiresAtMs - 60_000
    ) {
      return this.tokenCache.accessToken;
    }

    const credentials = Buffer.from(
      `${this.getClientId()}:${this.getClientSecret()}`,
      'utf8',
    ).toString('base64');

    let response: Response;
    try {
      response = await fetch(`${this.getBaseUrl()}/v1/oauth2/token`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${credentials}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: 'grant_type=client_credentials',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.error(`PayPal OAuth network error: ${msg}`);
      throw new BadGatewayException('No se pudo conectar con PayPal OAuth');
    }

    const payload = (await response.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error_description?: string;
    };

    if (!response.ok || !payload.access_token) {
      this.logger.error(
        `PayPal OAuth failed (${response.status}): ${payload.error_description ?? 'unknown'}`,
      );
      throw new BadGatewayException(
        'Error autenticando con las credenciales de PayPal',
      );
    }

    const expiresInSec =
      typeof payload.expires_in === 'number' && payload.expires_in > 120
        ? payload.expires_in
        : 3600;

    this.tokenCache = {
      accessToken: payload.access_token,
      expiresAtMs: Date.now() + expiresInSec * 1000,
      environment: env,
    };

    return payload.access_token;
  }

  private async requestJson<T>(
    path: string,
    init: RequestInit,
    retryOnAuth = true,
  ): Promise<{ status: number; ok: boolean; data: T; rawBody: unknown }> {
    const token = await this.getAccessToken(false);
    let response: Response;
    try {
      response = await fetch(`${this.getBaseUrl()}${path}`, {
        ...init,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...init.headers,
        },
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.error(`PayPal API network error on ${path}: ${msg}`);
      throw new BadGatewayException('Error de red al comunicar con PayPal');
    }

    if (response.status === 401 && retryOnAuth) {
      this.tokenCache = null;
      return this.requestJson<T>(path, init, false);
    }

    const rawBody: unknown = await response.json().catch(() => ({}));
    return {
      status: response.status,
      ok: response.ok,
      data: rawBody as T,
      rawBody,
    };
  }

  async createOrder(input: {
    productId: string;
    customId: string;
    description: string;
    amountEur: number;
    returnUrl: string;
    cancelUrl: string;
  }): Promise<{
    id: string;
    status: string;
    approvalUrl: string;
    raw: PayPalOrderResponse;
  }> {
    const res = await this.requestJson<PayPalOrderResponse>(
      '/v2/checkout/orders',
      {
        method: 'POST',
        headers: {
          Prefer: 'return=representation',
        },
        body: JSON.stringify({
          intent: 'CAPTURE',
          purchase_units: [
            {
              reference_id: input.productId,
              custom_id: input.customId,
              description: input.description.slice(0, 127),
              amount: {
                currency_code: 'EUR',
                value: input.amountEur.toFixed(2),
              },
            },
          ],
          payment_source: {
            paypal: {
              experience_context: {
                brand_name: 'VidaLoca MMORPG',
                locale: 'es-ES',
                shipping_preference: 'NO_SHIPPING',
                user_action: 'PAY_NOW',
                return_url: input.returnUrl,
                cancel_url: input.cancelUrl,
              },
            },
          },
        }),
      },
    );

    if (!res.ok || !res.data?.id) {
      const errBody = res.rawBody as PayPalApiErrorBody;
      this.logger.error(
        `PayPal createOrder failed (${res.status}): ${errBody?.message ?? 'unknown'}`,
      );
      throw new BadGatewayException(
        errBody?.details?.[0]?.description ??
          errBody?.message ??
          'PayPal rechazó la creación de la orden',
      );
    }

    const approvalLink =
      res.data.links?.find((l) => l.rel === 'payer-action') ??
      res.data.links?.find((l) => l.rel === 'approve');

    if (!approvalLink?.href) {
      throw new BadGatewayException(
        'PayPal no devolvió la URL de aprobación del pago',
      );
    }

    return {
      id: res.data.id,
      status: res.data.status,
      approvalUrl: approvalLink.href,
      raw: res.data,
    };
  }

  async captureOrder(externalOrderId: string): Promise<PayPalOrderResponse> {
    const res = await this.requestJson<PayPalOrderResponse>(
      `/v2/checkout/orders/${encodeURIComponent(externalOrderId)}/capture`,
      {
        method: 'POST',
        headers: {
          Prefer: 'return=representation',
        },
        body: '{}',
      },
    );

    if (!res.ok) {
      const errBody = res.rawBody as PayPalApiErrorBody;
      const issue = errBody?.details?.[0]?.issue ?? errBody?.name ?? '';
      if (issue === 'ORDER_ALREADY_CAPTURED') {
        return this.getOrder(externalOrderId);
      }
      this.logger.error(
        `PayPal captureOrder failed (${res.status}) for ${externalOrderId}: ${errBody?.message ?? 'unknown'}`,
      );
      const message =
        errBody?.details?.[0]?.description ??
        errBody?.message ??
        'No se pudo capturar el pago en PayPal';
      if (res.status === 422 || res.status === 400) {
        throw new BadRequestException(message);
      }
      throw new BadGatewayException(message);
    }

    return res.data;
  }

  async getOrder(externalOrderId: string): Promise<PayPalOrderResponse> {
    const res = await this.requestJson<PayPalOrderResponse>(
      `/v2/checkout/orders/${encodeURIComponent(externalOrderId)}`,
      { method: 'GET' },
    );

    if (!res.ok || !res.data?.id) {
      const errBody = res.rawBody as PayPalApiErrorBody;
      throw new BadGatewayException(
        errBody?.message ?? 'No se pudo consultar la orden en PayPal',
      );
    }

    return res.data;
  }

  async verifyWebhookSignature(
    headers: Record<string, string | string[] | undefined>,
    webhookEvent: Record<string, unknown>,
    rawBody?: string,
  ): Promise<boolean> {
    if (!this.isWebhookConfigured()) {
      return false;
    }

    const readHeader = (name: string): string => {
      const direct = headers[name] ?? headers[name.toLowerCase()];
      if (Array.isArray(direct)) return (direct[0] ?? '').trim();
      return typeof direct === 'string' ? direct.trim() : '';
    };

    const transmissionId = readHeader('paypal-transmission-id');
    const transmissionTime = readHeader('paypal-transmission-time');
    const certUrl = readHeader('paypal-cert-url');
    const authAlgo = readHeader('paypal-auth-algo');
    const transmissionSig = readHeader('paypal-transmission-sig');

    if (
      !transmissionId ||
      !transmissionTime ||
      !certUrl ||
      !authAlgo ||
      !transmissionSig
    ) {
      return false;
    }

    const trimmedRawBody = rawBody?.trim();
    const requestBody = trimmedRawBody
      ? `{"auth_algo":${JSON.stringify(authAlgo)},"cert_url":${JSON.stringify(certUrl)},"transmission_id":${JSON.stringify(transmissionId)},"transmission_sig":${JSON.stringify(transmissionSig)},"transmission_time":${JSON.stringify(transmissionTime)},"webhook_id":${JSON.stringify(this.getWebhookId())},"webhook_event":${trimmedRawBody}}`
      : JSON.stringify({
          auth_algo: authAlgo,
          cert_url: certUrl,
          transmission_id: transmissionId,
          transmission_sig: transmissionSig,
          transmission_time: transmissionTime,
          webhook_id: this.getWebhookId(),
          webhook_event: webhookEvent,
        });

    const res = await this.requestJson<{ verification_status?: string }>(
      '/v1/notifications/verify-webhook-signature',
      {
        method: 'POST',
        body: requestBody,
      },
    );

    return res.ok && res.data?.verification_status === 'SUCCESS';
  }
}
