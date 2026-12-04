import { afterEach, describe, expect, it, vi } from 'vitest';

import { vibrate } from '../vibrate';

afterEach(() => Reflect.deleteProperty(navigator, 'vibrate'));

describe('vibrate', () => {
  it('vibrates where the browser can', () => {
    const fake = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', { value: fake, configurable: true });
    vibrate('go');
    vibrate('rest');
    expect(fake).toHaveBeenNthCalledWith(1, [200]);
    expect(fake).toHaveBeenNthCalledWith(2, [200, 100, 200]);
  });

  it('is silent when the API is missing or throws', () => {
    expect(() => vibrate('go')).not.toThrow();
    Object.defineProperty(navigator, 'vibrate', {
      value: () => {
        throw new Error('blocked');
      },
      configurable: true,
    });
    expect(() => vibrate('rest')).not.toThrow();
  });
});
