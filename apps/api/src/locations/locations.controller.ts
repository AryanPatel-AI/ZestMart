import { BadRequestException, Body, Controller, Get, Post, Query } from '@nestjs/common';
import { Public } from '../auth/auth.decorators';
import { LocationsService } from './locations.service';

@Controller('api')
export class LocationsController {
  constructor(private readonly locationsService: LocationsService) {}

  @Public()
  @Get('locations/detect')
  detect(@Query('lat') lat?: string, @Query('lng') lng?: string) {
    return this.locationsService.detectLocation(
      lat ? Number(lat) : undefined,
      lng ? Number(lng) : undefined,
    );
  }

  @Public()
  @Get('locations/search')
  search(@Query('q') q = '') {
    return this.locationsService.searchLocations(q);
  }

  @Public()
  @Post('locations/validate')
  validate(
    @Body() body: { latitude?: number; longitude?: number; pincode?: string },
  ) {
    const hasPincode = typeof body?.pincode === 'string' && body.pincode.trim().length > 0;
    const hasCoords =
      typeof body?.latitude === 'number' &&
      !Number.isNaN(body.latitude) &&
      typeof body?.longitude === 'number' &&
      !Number.isNaN(body.longitude);

    if (!hasPincode && !hasCoords) {
      throw new BadRequestException('Either pincode or latitude and longitude must be provided');
    }

    return this.locationsService.validateServiceability(body);
  }

  @Public()
  @Get('stores/nearby')
  nearby(@Query('lat') lat?: string, @Query('lng') lng?: string, @Query('pincode') pincode?: string) {
    return this.locationsService.validateServiceability({
      latitude: lat ? Number(lat) : undefined,
      longitude: lng ? Number(lng) : undefined,
      pincode,
    });
  }

  @Public()
  @Get('stores/serviceability')
  serviceability(@Query('pincode') pincode?: string, @Query('lat') lat?: string, @Query('lng') lng?: string) {
    return this.locationsService.validateServiceability({
      latitude: lat ? Number(lat) : undefined,
      longitude: lng ? Number(lng) : undefined,
      pincode,
    });
  }
}
