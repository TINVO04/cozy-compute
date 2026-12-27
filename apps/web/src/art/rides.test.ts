import { afterEach, expect, it, vi } from 'vitest';
import { ridePicture, rideSheet } from './rides';

afterEach(() => vi.unstubAllGlobals());

it('a vehicle whose pictures have come is there at once, however it turns', async () => {
  const drawn = vi.fn();
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ drawImage: drawn }) }) });
  let come = () => {};
  vi.stubGlobal(
    'Image',
    class {
      onload = () => {};
      set src(_: string) {
        come = () => this.onload();
      }
    },
  );
  const later = vi.fn();
  ridePicture('sleigh_noel', 1, 0, false, later);
  expect(drawn).not.toHaveBeenCalled();
  come();
  await rideSheet('sleigh_noel');
  await vi.waitFor(() => expect(later).toHaveBeenCalledOnce());
  drawn.mockClear();
  // No waiting here: one frame without it would be seen as a blink.
  for (const dir of [0, 1, 2, 3]) ridePicture('sleigh_noel', dir, 2, true);
  expect(drawn).toHaveBeenCalledTimes(4);
});
