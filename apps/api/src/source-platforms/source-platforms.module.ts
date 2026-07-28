import { Module } from '@nestjs/common';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { FieldEncryptionService } from '../common/crypto/field-encryption.service';
import { PrismaModule } from '../common/prisma/prisma.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { SourcePlatformsController } from './source-platforms.controller';
import { SourcePlatformsService } from './source-platforms.service';

@Module({
  imports: [AuditLogsModule, PrismaModule, RealtimeModule],
  controllers: [SourcePlatformsController],
  providers: [SourcePlatformsService, FieldEncryptionService]
})
export class SourcePlatformsModule {}
