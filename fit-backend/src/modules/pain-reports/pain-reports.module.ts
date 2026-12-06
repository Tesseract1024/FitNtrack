import { Module } from '@nestjs/common';
import { AdminPainReportsController, MePainReportsController } from './pain-reports.controller';
import { PainReportsService } from './pain-reports.service';

@Module({
  controllers: [MePainReportsController, AdminPainReportsController],
  providers: [PainReportsService],
  exports: [PainReportsService],
})
export class PainReportsModule {}
