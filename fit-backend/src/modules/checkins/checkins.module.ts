import { Module } from '@nestjs/common';
import { AdminCheckinsController, MeCheckinsController } from './checkins.controller';
import { CheckinsService } from './checkins.service';

@Module({
  controllers: [AdminCheckinsController, MeCheckinsController],
  providers: [CheckinsService],
  exports: [CheckinsService],
})
export class CheckinsModule {}
