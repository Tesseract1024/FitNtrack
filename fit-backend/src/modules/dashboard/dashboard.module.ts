import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
import { ProgramsModule } from '../programs/programs.module';
import { DashboardController } from './dashboard.controller';
import { ClientTrackerService } from './client-tracker.service';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [ClientsModule, ProgramsModule],
  controllers: [DashboardController],
  providers: [DashboardService, ClientTrackerService],
})
export class DashboardModule {}
