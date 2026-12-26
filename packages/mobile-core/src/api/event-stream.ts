/** One event of a server-sent events stream: the JSON in its `data:` lines, or the raw text. */
export interface StreamEvent {
  name: string;
  data: unknown;
}

/**
 * Splits what a stream has sent so far into complete events and the unfinished rest, which waits
 * for the next chunk. Comment lines (`: ping`) are ignored, `\r\n` is accepted.
 */
export function parseEventStream(buffer: string): { events: StreamEvent[]; rest: string } {
  const normalized = buffer.replace(/\r\n/g, '\n');
  const blocks = normalized.split('\n\n');
  const rest = blocks.pop() ?? '';
  const events: StreamEvent[] = [];
  for (const block of blocks) {
    let name = 'message';
    const data: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) name = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    if (data.length === 0) continue;
    const text = data.join('\n');
    try {
      events.push({ name, data: JSON.parse(text) });
    } catch {
      events.push({ name, data: text });
    }
  }
  return { events, rest };
}

export interface EventStreamOptions {
  url: string;
  /** The headers of each connection (the session's token changes). */
  headers: () => Promise<Record<string, string>>;
  onEvent: (event: StreamEvent) => void;
  /** Called with `true` once the server answered and with `false` when the connection ends. */
  onConnection: (open: boolean) => void;
  /** Delays between attempts after a failure; the last one repeats. */
  retryMs?: readonly number[];
  xhr?: () => XMLHttpRequest;
}

const RETRY_MS = [1_000, 2_000, 5_000, 15_000, 30_000] as const;

/**
 * Listens to a server-sent events stream with an XMLHttpRequest: React Native's `fetch` cannot
 * read a body as it arrives and has no `EventSource`. Reconnects by itself (with growing delays)
 * when the connection drops; the server also ends each stream after a few minutes, which comes
 * back right away. Returns the function that stops it.
 */
export function openEventStream(options: EventStreamOptions): () => void {
  const retry = options.retryMs ?? RETRY_MS;
  let stopped = false;
  let failures = 0;
  let current: XMLHttpRequest | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const schedule = (afterClean: boolean) => {
    if (stopped) return;
    const wait = afterClean ? 0 : retry[Math.min(failures, retry.length - 1)]!;
    if (!afterClean) failures += 1;
    timer = setTimeout(() => void connect(), wait);
  };

  const connect = async () => {
    if (stopped) return;
    let headers: Record<string, string>;
    try {
      headers = await options.headers();
    } catch {
      schedule(false);
      return;
    }
    if (stopped) return;
    const xhr = options.xhr ? options.xhr() : new XMLHttpRequest();
    current = xhr;
    let read = 0;
    let rest = '';
    let opened = false;
    let ended = false;
    const finish = (clean: boolean) => {
      if (ended) return;
      ended = true;
      if (opened) options.onConnection(false);
      if (current === xhr) current = null;
      schedule(clean);
    };
    const consume = () => {
      const text = xhr.responseText;
      const { events, rest: left } = parseEventStream(rest + text.slice(read));
      read = text.length;
      rest = left;
      for (const event of events) options.onEvent(event);
    };
    xhr.open('GET', options.url);
    xhr.setRequestHeader('Accept', 'text/event-stream');
    xhr.setRequestHeader('Cache-Control', 'no-cache');
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.onreadystatechange = () => {
      if (xhr.readyState === 3 && !opened && xhr.status === 200) {
        opened = true;
        failures = 0;
        options.onConnection(true);
      }
      if (xhr.readyState >= 3 && xhr.status === 200) consume();
      // Done: a clean end (the server's time limit) reconnects at once; an error waits.
      if (xhr.readyState === 4) finish(xhr.status === 200);
    };
    xhr.onerror = () => finish(false);
    xhr.ontimeout = () => finish(false);
    xhr.send();
  };

  void connect();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    const xhr = current;
    current = null;
    xhr?.abort();
  };
}
