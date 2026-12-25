import { expect, it } from 'vitest';
import { buildOf } from './new-version';

it('tells builds apart by the script the page starts from', () => {
  expect(buildOf('<script type="module" src="/assets/index-DFW2H3PS.js"></script>')).toBe(
    '/assets/index-DFW2H3PS.js',
  );
  expect(buildOf('<script src="/assets/index-a_B-9.js">')).not.toBe(
    buildOf('<script src="/assets/index-b.js">'),
  );
  // A development page has no build to compare.
  expect(buildOf('<script type="module" src="/src/main.tsx"></script>')).toBeNull();
});
