import {
  Controller,
  Post,
  Delete,
  Body,
  UseGuards,
  Req,
  HttpCode,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import {
  RegisterDto,
  LoginDto,
  RefreshTokenDto,
  GuestLoginDto,
  ConvertGuestDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  DeleteAccountDto,
} from './dto/auth.dto';
import { AuthGuard } from '@nestjs/passport';

@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Post('register')
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  async register(@Body() registerDto: RegisterDto, @Req() req: Request) {
    return this.authService.register(registerDto, req.ip);
  }

  @Post('guest')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async guestLogin(@Body() dto: GuestLoginDto, @Req() req: Request) {
    return this.authService.guestLogin(dto, req.ip);
  }

  @Post('convert-guest')
  @UseGuards(AuthGuard('jwt'))
  @HttpCode(200)
  async convertGuest(
    @Req() req: Request & { user: { id: string } },
    @Body() dto: ConvertGuestDto,
  ) {
    return this.authService.convertGuest(req.user.id, dto, req.ip);
  }

  @Post('login')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async login(@Body() loginDto: LoginDto, @Req() req: Request) {
    return this.authService.login(loginDto, req.ip);
  }

  @Post('forgot-password')
  @HttpCode(200)
  @Throttle({ default: { limit: 3, ttl: 60000 } })
  async forgotPassword(@Body() dto: ForgotPasswordDto, @Req() req: Request) {
    return this.authService.requestPasswordReset(dto, req.ip);
  }

  @Post('reset-password')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async resetPassword(@Body() dto: ResetPasswordDto, @Req() req: Request) {
    return this.authService.resetPassword(dto, req.ip);
  }

  @Post('logout')
  @UseGuards(AuthGuard('jwt'))
  async logout(
    @Req() req: Request & { user: { id: string } },
    @Body('refreshToken') refreshToken?: string,
  ) {
    return this.authService.logout(req.user.id, refreshToken, req.ip);
  }

  @Post('refresh')
  @HttpCode(200)
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  async refreshTokens(
    @Body() refreshTokenDto: RefreshTokenDto,
    @Req() req: Request,
  ) {
    return this.authService.refreshTokens(refreshTokenDto.refreshToken, req.ip);
  }

  @Delete('account')
  @UseGuards(AuthGuard('jwt'))
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async deleteAccount(
    @Req() req: Request & { user: { id: string } },
    @Body() dto?: DeleteAccountDto,
  ) {
    return this.authService.deleteAccount(req.user.id, dto?.password, req.ip);
  }
}
