import { Controller, Get, Param, Query } from '@nestjs/common';
import { Public } from '../auth/auth.decorators';
import { CatalogService } from './catalog.service';

@Controller('api')
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Public()
  @Get('categories')
  categories() {
    return this.catalogService.getCategories();
  }

  @Public()
  @Get('banners')
  banners() {
    return this.catalogService.getBanners();
  }

  @Public()
  @Get('products')
  listProducts(
    @Query('storeId') storeId?: string,
    @Query('category') categorySlug?: string,
    @Query('q') q?: string,
    @Query('sort') sort?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.catalogService.getProducts({
      storeId,
      categorySlug,
      q,
      sort,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Public()
  @Get('products/search')
  searchProducts(
    @Query('q') q = '',
    @Query('storeId') storeId?: string,
    @Query('sort') sort?: string,
  ) {
    return this.catalogService.getProducts({ q, storeId, sort, limit: 30 });
  }

  @Public()
  @Get('products/trending')
  trendingProducts(@Query('storeId') storeId?: string) {
    return this.catalogService.getProducts({ storeId, trending: true, limit: 12 });
  }

  @Public()
  @Get('products/recommended')
  recommendedProducts(@Query('storeId') storeId?: string) {
    return this.catalogService.getProducts({ storeId, bestSeller: true, limit: 12 });
  }

  @Public()
  @Get('products/:idOrSlug')
  getProduct(@Param('idOrSlug') idOrSlug: string, @Query('storeId') storeId?: string) {
    return this.catalogService.getProductByIdOrSlug(idOrSlug, storeId);
  }
}
