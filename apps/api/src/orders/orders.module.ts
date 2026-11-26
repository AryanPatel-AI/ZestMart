import { Module } from '@nestjs/common';
import { CartModule } from '../cart/cart.module';
import { LocationsModule } from '../locations/locations.module';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

@Module({
  imports: [CartModule, LocationsModule],
  controllers: [OrdersController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
