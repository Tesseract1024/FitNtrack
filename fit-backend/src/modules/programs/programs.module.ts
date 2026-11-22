import { Module } from '@nestjs/common';
import { AdminProgramsController } from './programs.controller';
import { ProgramsService } from './programs.service';

@Module({
  controllers: [AdminProgramsController],
  providers: [ProgramsService],
  exports: [ProgramsService],
})
export class ProgramsModule {}
