import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { createOrderSchema } from '@zestmart/shared';
import { AuthUser, CurrentUser } from '../auth/auth.decorators';
import { ZodValidationPipe } from '../common/zod.pipe';
import { OrdersService } from './orders.service';

@Controller('api/orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post('quote')
  quote(
    @CurrentUser() user: AuthUser,
    @Body() body: { addressId: string; couponCode?: string },
  ) {
    return this.ordersService.quote(user.id, body.addressId, body.couponCode);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createOrderSchema)) body: any,
  ) {
    return this.ordersService.createOrder(user.id, body);
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.ordersService.listUserOrders(user.id);
  }

  @Get(':id')
  getOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.ordersService.getOrder(user.id, id);
  }

  @Get(':id/tracking')
  tracking(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.ordersService.getOrder(user.id, id);
  }

  @Post(':id/cancel')
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { reason?: string },
  ) {
    return this.ordersService.cancelOrder(user.id, id, body?.reason);
  }

  @Post(':id/reorder')
  reorder(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.ordersService.reorder(user.id, id);
  }
}
