import { Body, Controller, Get, Patch, Post, Req, Res } from '@nestjs/common';
import { sendOtpSchema, shopOwnerRegisterSchema, verifyOtpSchema } from '@zestmart/shared';
import { Response, Request } from 'express';
import { ZodValidationPipe } from '../common/zod.pipe';
import { AuthUser, CurrentUser, Public } from './auth.decorators';
import { AuthService } from './auth.service';

@Controller('api/auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('send-otp')
  sendOtp(@Body(new ZodValidationPipe(sendOtpSchema)) body: { phone: string }) {
    return this.authService.sendOtp(body.phone);
  }

  @Public()
  @Post('verify-otp')
  async verifyOtp(
    @Body(new ZodValidationPipe(verifyOtpSchema))
    body: { phone: string; otp: string; name?: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.verifyOtp({
      phone: body.phone,
      otp: body.otp,
      name: body.name,
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });

    res.cookie('zm_session', result.token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });

    return { user: result.user, token: result.token, expiresAt: result.expiresAt };
  }

  @Public()
  @Post('register-shop-owner')
  async registerShopOwner(
    @Body(new ZodValidationPipe(shopOwnerRegisterSchema))
    body: {
      phone: string;
      otp: string;
      ownerName: string;
      shopName: string;
      city: string;
      pincode: string;
      upiId: string;
    },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.registerShopOwner({
      ...body,
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });

    res.cookie('zm_session', result.token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });

    return {
      user: result.user,
      store: result.store,
      token: result.token,
      expiresAt: result.expiresAt,
    };
  }

  @Post('logout')
  async logout(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    await this.authService.logout(user.sessionId);
    res.clearCookie('zm_session', { path: '/' });
    return { message: 'Logged out' };
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.authService.getProfile(user.id);
  }

  @Patch('me')
  updateMe(
    @CurrentUser() user: AuthUser,
    @Body() body: { name?: string; email?: string; marketingOptIn?: boolean },
  ) {
    return this.authService.updateProfile(user.id, body);
  }
}
