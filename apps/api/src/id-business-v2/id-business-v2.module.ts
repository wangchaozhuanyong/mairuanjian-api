import { Module } from '@nestjs/common';
import { IdBusinessV2AccountsModule } from './accounts/id-business-v2-accounts.module';
import { IdBusinessV2ActivationsModule } from './activations/id-business-v2-activations.module';
import { IdBusinessV2BalancesModule } from './balances/id-business-v2-balances.module';
import { IdBusinessV2CustomersModule } from './customers/id-business-v2-customers.module';
import { IdBusinessV2ExchangeRatesModule } from './exchange-rates/id-business-v2-exchange-rates.module';
import { IdBusinessV2GiftCardsModule } from './gift-cards/id-business-v2-gift-cards.module';
import { IdBusinessV2OptionsModule } from './options/id-business-v2-options.module';
import { IdBusinessV2OrdersModule } from './orders/id-business-v2-orders.module';
import { IdBusinessV2RenewalsModule } from './renewals/id-business-v2-renewals.module';

@Module({
  imports: [
    IdBusinessV2OptionsModule,
    IdBusinessV2ExchangeRatesModule,
    IdBusinessV2CustomersModule,
    IdBusinessV2AccountsModule,
    IdBusinessV2ActivationsModule,
    IdBusinessV2BalancesModule,
    IdBusinessV2GiftCardsModule,
    IdBusinessV2OrdersModule,
    IdBusinessV2RenewalsModule
  ],
  controllers: []
})
export class IdBusinessV2Module {}
