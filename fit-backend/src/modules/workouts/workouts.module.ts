import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { ProgramsModule } from '../programs/programs.module';
import { AdminWorkoutsController, MeWorkoutsController } from './workouts.controller';
import { WorkoutsService } from './workouts.service';

@Module({
  imports: [ProgramsModule, ClientsModule],
  controllers: [MeWorkoutsController, AdminWorkoutsController],
  providers: [WorkoutsService],
  exports: [WorkoutsService],
})
export class WorkoutsModule {}
