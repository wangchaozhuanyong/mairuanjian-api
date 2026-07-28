import { PERMISSIONS_KEY } from '../../auth/auth.decorators';
import { IdBusinessV2OptionsController } from './id-business-v2-options.controller';

describe('IdBusinessV2OptionsController permissions', () => {
  it('keeps mutations behind dictionary management while allowing authenticated selector reads', () => {
    expect(Reflect.getMetadata(PERMISSIONS_KEY, IdBusinessV2OptionsController)).toEqual([
      'data.dictionary.manage'
    ]);
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, IdBusinessV2OptionsController.prototype.listSelectors)
    ).toEqual([]);
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, IdBusinessV2OptionsController.prototype.getBusinessTree)
    ).toEqual([]);
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, IdBusinessV2OptionsController.prototype.create)
    ).toBeUndefined();
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, IdBusinessV2OptionsController.prototype.update)
    ).toBeUndefined();
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, IdBusinessV2OptionsController.prototype.remove)
    ).toBeUndefined();
  });
});
