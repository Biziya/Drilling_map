import { useEffect, useState } from 'react';
import { readStored, writeStored } from '../../../utils/storage';

/**
 * State kept in localStorage under `key`, so it survives page switches and
 * browser refreshes. `parse` turns whatever is stored (possibly nothing, or
 * something an older build wrote) into a valid value.
 */
export function useStoredState<T>(key: string, parse: (stored: unknown) => T) {
  const [value, setValue] = useState<T>(() => parse(readStored(key)));

  useEffect(() => writeStored(key, value), [key, value]);

  return [value, setValue] as const;
}
