import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { cartItemSchema } from '@zestmart/shared';
import { AuthUser, CurrentUser } from '../auth/auth.decorators';
import { ZodValidationPipe } from '../common/zod.pipe';
import { CartService } from './cart.service';

@Controller('api/cart')
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @Get()
  getCart(@CurrentUser() user: AuthUser, @Query('storeId') storeId?: string) {
    return this.cartService.getOrCreateCart(user.id, storeId);
  }

  @Post('items')
  addItem(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(cartItemSchema)) body: any,
    @Query('storeId') storeId?: string,
  ) {
    return this.cartService.addItem(user.id, { ...body, storeId });
  }

  @Patch('items/:id')
  updateItem(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { quantity: number },
  ) {
    const quantity = Number(body?.quantity);
    if (Number.isNaN(quantity)) {
      throw new BadRequestException('Quantity must be a valid number');
    }
    if (quantity < 0) {
      throw new BadRequestException('Quantity cannot be negative');
    }
    return this.cartService.updateItem(user.id, id, quantity);
  }

  @Delete('items/:id')
  removeItem(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.cartService.removeItem(user.id, id);
  }

  @Post('coupon')
  applyCoupon(
    @CurrentUser() user: AuthUser,
    @Body() body: { code: string | null; storeId?: string },
  ) {
    return this.cartService.applyCoupon(user.id, body.code, body.storeId);
  }

  @Delete()
  clearCart(@CurrentUser() user: AuthUser, @Query('storeId') storeId?: string) {
    return this.cartService.clearCart(user.id, storeId);
  }
}
