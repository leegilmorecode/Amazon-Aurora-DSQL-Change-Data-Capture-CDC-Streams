// sample orders our customers place. the api works out the total, so a basket never
// carries a price we would have to trust

export interface SampleOrder {
  name: string;
  body: Record<string, unknown>;
}

export const sampleOrders: SampleOrder[] = [
  {
    name: 'an enduro bike and two bottles (white glove, £2,529.00)',
    body: {
      customerId: 'cus_lee',
      currency: 'GBP',
      shippingCountry: 'GB',
      items: [
        {
          sku: 'GB-ENDURO-M',
          name: 'Gilmore Enduro 29 (Medium)',
          category: 'bike',
          quantity: 1,
          unitPricePence: 249_900,
        },
        {
          sku: 'GB-BOTTLE-750',
          name: 'Insulated Bottle 750ml',
          category: 'accessory',
          quantity: 2,
          unitPricePence: 1_500,
        },
      ],
    },
  },
  {
    name: 'a set of wheels shipped to ireland (international courier)',
    body: {
      customerId: 'cus_aoife',
      currency: 'GBP',
      shippingCountry: 'IE',
      items: [
        {
          sku: 'GB-WHEEL-CARBON',
          name: 'Carbon Wheelset 29',
          category: 'wheelset',
          quantity: 1,
          unitPricePence: 89_900,
        },
      ],
    },
  },
  {
    name: 'a chain and some tyre levers (standard, £26.98)',
    body: {
      customerId: 'cus_sam',
      currency: 'GBP',
      shippingCountry: 'GB',
      items: [
        {
          sku: 'GB-CHAIN-12',
          name: '12 Speed Chain',
          category: 'component',
          quantity: 1,
          unitPricePence: 2_199,
        },
        {
          sku: 'GB-LEVERS',
          name: 'Tyre Levers (pair)',
          category: 'accessory',
          quantity: 1,
          unitPricePence: 499,
        },
      ],
    },
  },
  {
    name: 'an order with no items (rejected before it reaches the database)',
    body: {
      customerId: 'cus_lee',
      currency: 'GBP',
      shippingCountry: 'GB',
      items: [],
    },
  },
];
