import { describe, expect, it } from 'vitest';

import { getItemCount, getShippingMethod, getTotalPence } from './order';

const bike = {
  category: 'bike' as const,
  quantity: 1,
  unitPricePence: 149_900,
};
const accessory = {
  category: 'accessory' as const,
  quantity: 2,
  unitPricePence: 2_500,
};
const component = {
  category: 'component' as const,
  quantity: 1,
  unitPricePence: 8_999,
};

describe('getTotalPence', () => {
  it('multiplies each line by its quantity', () => {
    expect(getTotalPence([bike, accessory])).toBe(154_900);
  });

  it('is zero for no items', () => {
    expect(getTotalPence([])).toBe(0);
  });
});

describe('getItemCount', () => {
  it('counts every unit, not every line', () => {
    expect(getItemCount([bike, accessory])).toBe(3);
  });
});

describe('getShippingMethod', () => {
  it('ships orders outside the uk by international courier', () => {
    expect(
      getShippingMethod({
        totalPence: 149_900,
        shippingCountry: 'IE',
        items: [bike],
      }),
    ).toBe('INTERNATIONAL_COURIER');
  });

  it.each([
    [149_999, 'TRACKED'],
    [150_000, 'WHITE_GLOVE'],
    [349_900, 'WHITE_GLOVE'],
  ])('ships a uk bike order of %s pence as %s', (totalPence, expected) => {
    expect(
      getShippingMethod({ totalPence, shippingCountry: 'GB', items: [bike] }),
    ).toBe(expected);
  });

  it('tracks frames', () => {
    expect(
      getShippingMethod({
        totalPence: 60_000,
        shippingCountry: 'GB',
        items: [accessory, { ...bike, category: 'frame' as const }],
      }),
    ).toBe('TRACKED');
  });

  it('ships small uk orders as standard', () => {
    expect(
      getShippingMethod({
        totalPence: 8_999,
        shippingCountry: 'GB',
        items: [component, accessory],
      }),
    ).toBe('STANDARD');
  });
});
