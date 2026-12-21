export const productCategories = [
  'bike',
  'frame',
  'wheelset',
  'component',
  'accessory',
] as const;

export type ProductCategory = (typeof productCategories)[number];

export const orderStatuses = ['PLACED'] as const;

export type OrderStatus = (typeof orderStatuses)[number];

// we ship from the uk
export const homeCountry = 'GB';

// orders of £1,500 or more are collected by a two person courier
export const whiteGloveThresholdPence = 150_000;

export const shippingMethods = [
  'STANDARD',
  'TRACKED',
  'WHITE_GLOVE',
  'INTERNATIONAL_COURIER',
] as const;

export type ShippingMethod = (typeof shippingMethods)[number];

// a built bike or a frame is big and fragile, so it is never sent as a standard parcel
const trackedCategories: readonly ProductCategory[] = ['bike', 'frame'];

interface OrderLine {
  category: ProductCategory;
  quantity: number;
  unitPricePence: number;
}

/**
 * The order total in pence. Prices are integers, so there is no rounding to argue about.
 */
export function getTotalPence(items: OrderLine[]): number {
  return items.reduce(
    (total, { quantity, unitPricePence }) => total + quantity * unitPricePence,
    0,
  );
}

export function getItemCount(items: Pick<OrderLine, 'quantity'>[]): number {
  return items.reduce((count, { quantity }) => count + quantity, 0);
}

/**
 * Decides how the warehouse ships an order.
 */
export function getShippingMethod({
  totalPence,
  shippingCountry,
  items,
}: {
  totalPence: number;
  shippingCountry: string;
  items: Pick<OrderLine, 'category'>[];
}): ShippingMethod {
  if (shippingCountry !== homeCountry) return 'INTERNATIONAL_COURIER';

  if (totalPence >= whiteGloveThresholdPence) return 'WHITE_GLOVE';

  if (items.some(({ category }) => trackedCategories.includes(category))) {
    return 'TRACKED';
  }

  return 'STANDARD';
}
