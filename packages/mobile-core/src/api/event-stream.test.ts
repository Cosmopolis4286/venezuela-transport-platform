import { describe, expect, it } from 'vitest';
import { parseEventStream } from './event-stream';

describe('parseEventStream', () => {
  it('reads complete events and keeps the unfinished one for later', () => {
    const first = parseEventStream('data: {"kind":"ready"}\n\ndata: {"kind":"chan');
    expect(first.events).toEqual([{ name: 'message', data: { kind: 'ready' } }]);
    const second = parseEventStream(first.rest + 'ged"}\n\n');
    expect(second.events).toEqual([{ name: 'message', data: { kind: 'changed' } }]);
    expect(second.rest).toBe('');
  });

  it('accepts CRLF, named events, comments and plain text', () => {
    const { events } = parseEventStream(
      ': hello\r\n\r\nevent: tick\r\ndata: 7\r\n\r\ndata: not json\n\n',
    );
    expect(events).toEqual([
      { name: 'tick', data: 7 },
      { name: 'message', data: 'not json' },
    ]);
  });

  it('joins multi-line data and ignores blocks without data', () => {
    expect(parseEventStream('data: a\ndata: b\n\nevent: x\n\n').events).toEqual([
      { name: 'message', data: 'a\nb' },
    ]);
  });
});
