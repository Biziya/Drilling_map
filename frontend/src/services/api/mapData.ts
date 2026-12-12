import { ApiError, apiUrl, getErrorMessage, readBody, requestJson } from './http';
import { APP_CONFIG } from '../../config/app';
import { isDrillholeApiRecord } from '../../types/drillhole';
import type { DrillholeApiRecord } from '../../types/drillhole';

export interface FetchOptions {
  /**
   * Skip the backend's few-minute cache and reload from the database. Only
   * the Refresh button asks for this; page loads take the cached copy.
   */
  refresh?: boolean;
}

/** Fetches one map's dataset. */
export type FetchDrillholeRecords = (options?: FetchOptions) => Promise<DrillholeApiRecord[]>;

/**
 * Builds the fetcher for one map endpoint.
 *
 * The array check is the contract with the backend and fails loudly, because
 * a single object reaching `.map()` downstream would crash the page. Entries
 * within the array are filtered, not rejected: one malformed row must not
 * cost the user every other drillhole.
 */
function createMapFetcher(path: string, subject: string, loadError: string): FetchDrillholeRecords {
  return async ({ refresh = false } = {}) => {
    const response = await requestJson(apiUrl(refresh ? `${path}?refresh=true` : path), {
      connectionErrorMessage: `Unable to connect to the ${subject} API.`,
      timeoutMs: APP_CONFIG.connection.requestTimeoutMs,
    });
    const body = await readBody(response);

    if (!response.ok) throw new ApiError('http', getErrorMessage(body, loadError), { status: response.status });
    if (!Array.isArray(body)) {
      throw new ApiError('invalid-response', `The ${subject} API returned an invalid response. Expected a JSON array.`);
    }

    return body.filter(isDrillholeApiRecord);
  };
}

export const fetchDrillholeMap = createMapFetcher('/api/exploration-map', 'drillhole', 'Unable to load drillholes.');
export const fetchTechnoMap = createMapFetcher('/api/techno-map', 'TechnoMap', 'Unable to load TechnoMap records.');
