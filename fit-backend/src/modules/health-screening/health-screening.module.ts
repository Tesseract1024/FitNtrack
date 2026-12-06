import { Global, Module } from '@nestjs/common';
import { HealthScreeningController } from './health-screening.controller';
import { HealthScreeningService } from './health-screening.service';

@Global()
@Module({
  controllers: [HealthScreeningController],
  providers: [HealthScreeningService],
  exports: [HealthScreeningService],
})
export class HealthScreeningModule {}
