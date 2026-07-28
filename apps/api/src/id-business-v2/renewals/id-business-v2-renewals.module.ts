import { Module } from '@nestjs/common';
import { IdBusinessV2ActivationsModule } from '../activations/id-business-v2-activations.module';
import { IdBusinessV2BalancesModule } from '../balances/id-business-v2-balances.module';
import { IdBusinessV2OrdersModule } from '../orders/id-business-v2-orders.module';
import { IdBusinessV2ManualRenewalService } from './id-business-v2-manual-renewal.service';
import { IdBusinessV2RenewalsController } from './id-business-v2-renewals.controller';
import { IdBusinessV2RenewalsService } from './id-business-v2-renewals.service';

@Module({
  imports: [IdBusinessV2ActivationsModule, IdBusinessV2BalancesModule, IdBusinessV2OrdersModule],
  controllers: [IdBusinessV2RenewalsController],
  providers: [IdBusinessV2RenewalsService, IdBusinessV2ManualRenewalService],
  exports: [IdBusinessV2RenewalsService, IdBusinessV2ManualRenewalService]
})
export class IdBusinessV2RenewalsModule {}
