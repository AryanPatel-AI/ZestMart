import { Body, Controller, Delete, Get, Header, Param, Patch, Post, Query } from '@nestjs/common';
import { OrderStatus, UserRole } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../auth/auth.decorators';
import { AdminService } from './admin.service';

@Roles(UserRole.ADMIN, UserRole.STAFF)
@Controller('api/admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('dashboard')
  dashboard() {
    return this.adminService.getDashboard();
  }

  @Get('orders')
  orders(@Query('status') status?: OrderStatus) {
    return this.adminService.listOrders(status);
  }

  @Patch('orders/:id/status')
  updateOrderStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { status: OrderStatus; note?: string },
  ) {
    return this.adminService.updateOrderStatus(user.id, id, body.status, body.note);
  }

  @Post('orders/:id/assign')
  assignRider(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { partnerId: string },
  ) {
    return this.adminService.assignDeliveryPartner(user.id, id, body.partnerId);
  }

  @Get('products')
  products() {
    return this.adminService.listProducts();
  }

  @Post('products')
  createProduct(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.adminService.createProduct(user.id, body);
  }

  @Patch('products/:id')
  updateProduct(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.adminService.updateProduct(user.id, id, body);
  }

  @Delete('products/:id')
  deleteProduct(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.adminService.deleteProduct(user.id, id);
  }

  @Post('categories')
  createCategory(@Body() body: any) {
    return this.adminService.createCategory(body);
  }

  @Get('inventory')
  inventory() {
    return this.adminService.listInventory();
  }

  @Patch('inventory/:id')
  updateInventory(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { availableQty: number; reason?: string },
  ) {
    return this.adminService.updateInventory(user.id, id, Number(body.availableQty), body.reason);
  }

  @Get('customers')
  customers() {
    return this.adminService.listCustomers();
  }

  @Get('delivery-partners')
  deliveryPartners() {
    return this.adminService.listDeliveryPartners();
  }

  @Get('stores')
  stores() {
    return this.adminService.listStores();
  }

  @Get('coupons')
  coupons() {
    return this.adminService.listCoupons();
  }

  @Post('coupons')
  createCoupon(@Body() body: any) {
    return this.adminService.createCoupon(body);
  }

  @Get('banners')
  banners() {
    return this.adminService.listBanners();
  }

  @Post('banners')
  createBanner(@Body() body: any) {
    return this.adminService.createBanner(body);
  }

  @Get('settings')
  settings() {
    return this.adminService.getSettings();
  }

  @Patch('settings/:key')
  updateSetting(@Param('key') key: string, @Body() body: { value: any }) {
    return this.adminService.updateSetting(key, body.value);
  }

  @Get('reports/sales.csv')
  @Header('Content-Type', 'text/csv')
  @Header('Content-Disposition', 'attachment; filename="zestmart-sales.csv"')
  exportSales() {
    return this.adminService.exportSalesCsv();
  }
}
