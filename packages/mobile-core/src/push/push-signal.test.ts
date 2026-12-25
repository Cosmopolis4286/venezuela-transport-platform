import { describe, expect, it, vi } from 'vitest';
import { notifyPushArrived, onPushArrived } from './push-signal';

describe('push signal', () => {
  it('tells every listener, and stops after unsubscribing', () => {
    const a = vi.fn();
    const b = vi.fn();
    const stopA = onPushArrived(a);
    onPushArrived(b);
    notifyPushArrived();
    stopA();
    notifyPushArrived();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);
  });

  it('survives a listener that unsubscribes while being called', () => {
    const calls: string[] = [];
    const stop = onPushArrived(() => {
      calls.push('first');
      stop();
    });
    onPushArrived(() => calls.push('second'));
    notifyPushArrived();
    expect(calls).toEqual(['first', 'second']);
  });
});
