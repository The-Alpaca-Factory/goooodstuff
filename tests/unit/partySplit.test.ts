import { describe, expect, it } from 'vitest';
import { splitPeople } from '../../src/utils/partySplit';

describe('splitPeople', () => {
  it.each([
    [2, 1, 1, { adults: 1, youths: 1 }],
    [1, 1, 1, { adults: 1, youths: 0 }],
    [3, 2, 0, { adults: 3, youths: 0 }],
    [2, 0, 2, { adults: 0, youths: 2 }],
    [1, 0, 2, { adults: 0, youths: 1 }],
  ])('%s people from %s adults, %s youths', (people, a, y, expected) => {
    expect(splitPeople(people, a, y)).toEqual(expected);
  });
});
