/**
 * Plays the part of our customers: posts a few orders to the api, and one which is
 * rejected, so we can watch them travel from the transaction to the warehouse.
 *
 * usage: npm run send     (reads the api url from cdk-outputs.json after a deploy)
 */

import { sampleOrders } from './lib/sample-orders';
import { getApiUrl } from './lib/sender-config';

async function main() {
  const apiUrl = getApiUrl();

  console.log(`placing orders at ${apiUrl}/orders\n`);

  for (const { name, body } of sampleOrders) {
    const response = await fetch(`${apiUrl}/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

    const result = (await response.json()) as {
      orderId?: string;
      eventId?: string;
      message?: string;
    };

    const icon = response.ok ? '✔' : '✖';
    const detail = response.ok
      ? `order ${result.orderId} · event ${result.eventId}`
      : result.message?.split('\n')[0];

    console.log(`${icon} ${response.status} ${name}\n    ${detail}`);
  }

  console.log(`
each accepted order committed its OrderCreated event to the outbox in the same
transaction. the cdc stream carries the new outbox row to kinesis, the event filter keeps
the order and item rows away from the publisher, and the warehouse records the pick.

give it a few seconds, then look at the warehouse table, the publisher's logs for the
replication lag, and the BehindSourceLag metric in AWS/AuroraDSQL`);
}

main().catch((error) => {
  console.error('\n✖ placing orders failed:', error.message);
  process.exit(1);
});
