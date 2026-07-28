import { PERMISSIONS_KEY } from '../auth/auth.decorators';
import { MaintenanceController } from './maintenance.controller';

describe('MaintenanceController runtime config permissions', () => {
  it('allows authenticated runtime reads while keeping configuration writes restricted', () => {
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, MaintenanceController.prototype.getMenuConfig)
    ).toEqual([]);
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, MaintenanceController.prototype.getThemeConfig)
    ).toEqual([]);
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, MaintenanceController.prototype.saveMenuConfig)
    ).toEqual(['maintenance.menu_config.manage']);
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, MaintenanceController.prototype.saveThemeConfig)
    ).toEqual(['maintenance.theme_config.manage']);
  });
});
