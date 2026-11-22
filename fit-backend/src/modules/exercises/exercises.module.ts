import { Module } from '@nestjs/common';
import { AdminExercisesController, MeExercisesController } from './exercises.controller';
import { ExercisesService } from './exercises.service';

@Module({
  controllers: [AdminExercisesController, MeExercisesController],
  providers: [ExercisesService],
  exports: [ExercisesService],
})
export class ExercisesModule {}
