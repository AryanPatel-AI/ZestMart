import { Body, Controller, Get, Headers, Param, Post, Req } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { z } from 'zod';
import { AuthUser, CurrentUser, Public, Roles } from '../auth/auth.decorators';
import { ZodValidationPipe } from '../common/zod.pipe';
import { PaymentsService } from './payments.service';

const adminVerifySchema = z.object({
  orderId: z.string().trim().min(1, 'orderId is required').uuid('orderId must be a valid UUID'),
  utrNumber: z.string().optional(),
});

@Controller('api')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('payments/create')
  create(@CurrentUser() user: AuthUser, @Body() body: { orderId: string }) {
    return this.paymentsService.createPaymentOrder(user.id, body.orderId);
  }

  @Post('payments/utr')
  submitUtr(
    @CurrentUser() user: AuthUser,
    @Body() body: { orderId: string; utrNumber: string },
  ) {
    return this.paymentsService.submitUtr(user.id, body.orderId, body.utrNumber);
  }

  @Get('payments/check/:orderId')
  checkOrder(@CurrentUser() user: AuthUser, @Param('orderId') orderId: string) {
    return this.paymentsService.verifyOrderStatusFromGateway(user.id, orderId);
  }

  @Roles(UserRole.ADMIN, UserRole.STAFF)
  @Post('payments/admin-verify')
  adminVerify(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(adminVerifySchema)) body: { orderId: string; utrNumber?: string },
  ) {
    return this.paymentsService.adminVerifyPayment(user.id, body.orderId, body.utrNumber);
  }

  @Public()
  @Post('payments/webhook')
  webhook(@Req() req: any, @Headers('x-signature') sig = '') {
    const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    return this.paymentsService.handleWebhook(raw, sig);
  }

  @Get('payments/:id')
  getPayment(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.paymentsService.getPayment(user.id, id);
  }

  @Roles(UserRole.ADMIN, UserRole.STAFF)
  @Post('refunds')
  refund(
    @CurrentUser() user: AuthUser,
    @Body() body: { orderId: string; reason: string },
  ) {
    return this.paymentsService.processRefund(user.id, body.orderId, body.reason);
  }
}
