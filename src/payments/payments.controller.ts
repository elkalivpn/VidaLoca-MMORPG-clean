import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import {
  CapturePayPalOrderDto,
  CreatePayPalOrderDto,
} from './dto/payments.dto';
import { PaymentsService } from './payments.service';

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get('catalog')
  getCatalog() {
    return this.paymentsService.getCatalog();
  }

  @Get('orders')
  @UseGuards(AuthGuard('jwt'))
  @ApiBearerAuth()
  getOrders(@CurrentUser('id') userId: string) {
    return this.paymentsService.getPlayerOrders(userId);
  }

  @Post('paypal/create-order')
  @UseGuards(AuthGuard('jwt'))
  @ApiBearerAuth()
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  createPayPalOrder(
    @CurrentUser('id') userId: string,
    @Body() dto: CreatePayPalOrderDto,
    @Req() req: Request,
  ) {
    return this.paymentsService.createPayPalOrder(userId, dto, req.ip);
  }

  @Post('paypal/capture-order')
  @UseGuards(AuthGuard('jwt'))
  @ApiBearerAuth()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  capturePayPalOrder(
    @CurrentUser('id') userId: string,
    @Body() dto: CapturePayPalOrderDto,
    @Req() req: Request,
  ) {
    return this.paymentsService.capturePayPalOrder(userId, dto.orderId, req.ip);
  }

  @Post('paypal/webhook')
  @HttpCode(200)
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  handlePayPalWebhook(
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Body() payload: Record<string, unknown>,
    @Req() req: Request,
  ) {
    const rawBody = (req as Request & { rawBody?: string }).rawBody;
    return this.paymentsService.handlePayPalWebhook(
      headers,
      payload,
      req.ip,
      rawBody,
    );
  }
}
