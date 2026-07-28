import { Controller, Get, Query } from '@nestjs/common';
import { RequirePermissions } from '../../auth/auth.decorators';
import { IdBusinessV2TopupWorkbenchService } from './id-business-v2-topup-workbench.service';

@Controller('id-business-v2/balances')
export class IdBusinessV2BalancesController {
  constructor(private readonly topupWorkbenchService: IdBusinessV2TopupWorkbenchService) {}

  @Get('workbench')
  @RequirePermissions('apple.balance.view')
  listTopupWorkbench(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('countryOptionId') countryOptionId?: string,
    @Query('balancePreset') balancePreset?: string,
    @Query('balanceMin') balanceMin?: string,
    @Query('balanceMax') balanceMax?: string,
    @Query('onlyNormal') onlyNormal?: string,
    @Query('sortBy') sortBy?: string,
    @Query('sortOrder') sortOrder?: string
  ) {
    return this.topupWorkbenchService.list({
      page,
      pageSize,
      countryOptionId,
      balancePreset,
      balanceMin,
      balanceMax,
      onlyNormal,
      sortBy,
      sortOrder
    });
  }
}
