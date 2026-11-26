import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { OrderStatus, UserRole } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../auth/auth.decorators';
import { DeliveryService } from './delivery.service';

@Roles(UserRole.DELIVERY_PARTNER, UserRole.ADMIN)
@Controller('api/delivery')
export class DeliveryController {
  constructor(private readonly deliveryService: DeliveryService) {}

  @Get('orders')
  orders(@CurrentUser() user: AuthUser) {
    return this.deliveryService.getOrders(user.id);
  }

  @Post('orders/:id/accept')
  accept(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { accept?: boolean },
  ) {
    return this.deliveryService.acceptOrReject(user.id, id, body?.accept !== false);
  }

  @Patch('orders/:id/status')
  updateStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { status: OrderStatus },
  ) {
    return this.deliveryService.updateStatus(user.id, id, body.status);
  }

  @Post('orders/:id/location')
  updateLocation(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { latitude: number; longitude: number },
  ) {
    return this.deliveryService.updateLocation(user.id, id, body.latitude, body.longitude);
  }

  @Get('earnings')
  earnings(@CurrentUser() user: AuthUser) {
    return this.deliveryService.getEarnings(user.id);
  }

  @Patch('availability')
  availability(@CurrentUser() user: AuthUser, @Body() body: { isAvailable: boolean }) {
    return this.deliveryService.toggleAvailability(user.id, body.isAvailable);
  }
}
