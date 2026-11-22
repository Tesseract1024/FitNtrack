import { Module } from '@nestjs/common';
import { CheckinsModule } from '../checkins/checkins.module';
import { ClientsModule } from '../clients/clients.module';
import { AdminTrackingController, MeTrackingController } from './tracking.controller';
import { TrackingService } from './tracking.service';

@Module({
  imports: [CheckinsModule, ClientsModule],
  controllers: [MeTrackingController, AdminTrackingController],
  providers: [TrackingService],
  exports: [TrackingService],
})
export class TrackingModule {}
