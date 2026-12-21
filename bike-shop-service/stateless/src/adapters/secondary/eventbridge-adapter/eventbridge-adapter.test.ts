import {
  EventBridgeClient,
  PutEventsCommand,
} from '@aws-sdk/client-eventbridge';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { putEvents } from './eventbridge-adapter';

const send = vi.spyOn(EventBridgeClient.prototype, 'send');

const event = (id: string) => ({
  reference: id,
  entry: { DetailType: 'OrderCreated', Detail: JSON.stringify({ id }) },
});

beforeEach(() => {
  send.mockReset();
  send.mockImplementation(async () => ({ FailedEntryCount: 0, Entries: [] }));
});

describe('putEvents', () => {
  it('puts the events on the bus', async () => {
    await expect(putEvents([event('a'), event('b')])).resolves.toEqual({
      failed: [],
    });

    const command = send.mock.calls[0][0] as PutEventsCommand;
    expect(command).toBeInstanceOf(PutEventsCommand);
    expect(command.input.Entries).toHaveLength(2);
  });

  it('splits the events into calls of ten, which is the eventbridge limit', async () => {
    const events = Array.from({ length: 23 }, (_, i) => event(String(i)));

    await putEvents(events);

    expect(send).toHaveBeenCalledTimes(3);
    expect(
      send.mock.calls.map(
        ([command]) => (command as PutEventsCommand).input.Entries?.length,
      ),
    ).toEqual([10, 10, 3]);
  });

  it('returns the references of the entries eventbridge rejected', async () => {
    // PutEvents can return a 200 with individual entries failed
    send.mockImplementationOnce(async () => ({
      FailedEntryCount: 1,
      Entries: [
        { EventId: 'published' },
        { ErrorCode: 'InternalException', ErrorMessage: 'try again' },
      ],
    }));

    await expect(putEvents([event('a'), event('b')])).resolves.toEqual({
      failed: ['b'],
    });
  });
});
