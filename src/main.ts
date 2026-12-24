import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import express from 'express';
import type * as http from 'node:http';
import { RedisIoAdapter } from './realtime/redis-io.adapter';
import { NativeWsBridge } from './realtime/native-ws.bridge';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';

async function bootstrap() {
  const isProductionEnv = process.env.NODE_ENV === 'production';
  const app = await NestFactory.create(AppModule, {
    logger: isProductionEnv
      ? ['error', 'warn', 'log']
      : ['error', 'warn', 'log', 'debug', 'verbose'],
  });

  const configService = app.get(ConfigService);
  const port = configService.get<number>('PORT', 3000);
  const allowedOriginsEnv = [
    configService.get<string>('FRONTEND_URL', ''),
    configService.get<string>('ALLOWED_ORIGINS', ''),
  ]
    .join(',')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const isProduction =
    configService.get<string>('NODE_ENV') === 'production' || isProductionEnv;
  const frontendOrigins = Array.from(
    new Set([
      ...allowedOriginsEnv,
      'https://vidaloca.nexusaiholding.com',
      'https://vidaloca-api.nexusaiholding.com',
      'https://vidaloca-mmorpg.vercel.app',
      ...(isProduction ? [] : ['http://localhost:3001']),
    ]),
  );

  // Hardening: remove Express fingerprint & enforce strict security headers
  const expressApp = app.getHttpAdapter().getInstance() as express.Express;
  expressApp.disable('x-powered-by');
  if (isProduction) {
    // Trust single reverse-proxy hop (Lightsail / LB) so req.ip reflects real client IP
    expressApp.set('trust proxy', 1);
  }
  app.use(
    helmet({
      contentSecurityPolicy: isProduction
        ? {
            directives: {
              defaultSrc: ["'self'"],
              baseUri: ["'self'"],
              formAction: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'"],
              imgSrc: ["'self'", 'data:', 'https:'],
              connectSrc: ["'self'", ...frontendOrigins, 'wss:', 'https:'],
              objectSrc: ["'none'"],
              frameAncestors: ["'none'"],
            },
          }
        : false,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      crossOriginEmbedderPolicy: false,
      hsts: isProduction
        ? { maxAge: 31536000, includeSubDomains: true }
        : false,
    }),
  );
  app.use(
    express.json({
      limit: '100kb',
      verify: (req, _res, buf) => {
        if (req.url?.includes('/payments/paypal/webhook')) {
          (req as http.IncomingMessage & { rawBody?: string }).rawBody =
            buf.toString('utf8');
        }
      },
    }),
  );
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));

  // WebSocket (Socket.IO) adapter (Redis when REDIS_URL is configured, fallback in-memory)
  const redisIoAdapter = new RedisIoAdapter(app, configService);
  await redisIoAdapter.connectToRedis();
  app.useWebSocketAdapter(redisIoAdapter);

  app.enableCors({
    origin: isProduction
      ? (
          origin: string | undefined,
          callback: (err: Error | null, allow?: boolean) => void,
        ) => {
          if (
            !origin ||
            frontendOrigins.includes(origin) ||
            /^https:\/\/vidaloca[a-z0-9-]*\.vercel\.app$/.test(origin) ||
            /^https:\/\/([a-z0-9-]+\.)?nexusaiholding\.com$/.test(origin)
          ) {
            callback(null, true);
          } else {
            // Deny cross-origin request cleanly without emitting ACAO or triggering HTTP 500
            callback(null, false);
          }
        }
      : true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
      stopAtFirstError: false,
    }),
  );

  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new TransformInterceptor());
  app.setGlobalPrefix('api');

  const enableSwagger =
    !isProduction || configService.get<string>('ENABLE_SWAGGER') === 'true';

  if (enableSwagger) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('VidaLoca MMORPG API')
      .setDescription(
        'API del MMORPG de mundo libre ambientado en España. Tú decides quién eres. Incluye WebSocket en /game.',
      )
      .setVersion('1.0.0')
      .addBearerAuth()
      .addTag('auth')
      .addTag('players')
      .addTag('missions')
      .addTag('vehicles')
      .addTag('properties')
      .addTag('skills')
      .addTag('achievements')
      .addTag('battle-pass')
      .addTag('clans')
      .addTag('payments')
      .addTag('realtime')
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  const nativeWsBridge = app.get(NativeWsBridge);
  nativeWsBridge.attach(app.getHttpServer() as http.Server);

  app.enableShutdownHooks();
  await app.listen(port);

  const logger = new Logger('Bootstrap');
  logger.log(`🚀 VidaLoca MMORPG Backend → http://localhost:${port}`);
  if (enableSwagger) {
    logger.log(`📚 Swagger → http://localhost:${port}/api/docs`);
  } else {
    logger.log('📚 Swagger disabled in production');
  }
  logger.log(`🔌 WebSocket → ws://localhost:${port}/game`);
  logger.log(`🎮 Native UE5 WebSocket → ws://localhost:${port}/ws-native`);
  logger.log(
    `🌍 CORS: ${isProduction ? frontendOrigins.join(', ') : 'development (open)'}`,
  );
}

bootstrap().catch((err) => {
  console.error('❌ Failed to start VidaLoca backend:', err);
  process.exit(1);
});
