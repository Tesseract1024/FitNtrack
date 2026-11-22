import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminClientsController } from './admin-clients.controller';
import { ClientsService } from './clients.service';
import { MeController } from './me.controller';

@Module({
  imports: [AuthModule],
  controllers: [AdminClientsController, MeController],
  providers: [ClientsService],
  exports: [ClientsService],
})
export class ClientsModule {}
