using System.Collections.Concurrent;
using Microsoft.Extensions.Caching.Memory;

namespace Backend.Services;

/// <summary>
/// Keeps each map's dataset for a few minutes. The map queries take about
/// 5-15 seconds and the source refreshes at most daily, so re-running them
/// on every page visit made each one wait for no new data.
///
/// Requests that arrive while a load is running wait for that load instead
/// of starting their own query. A refresh (the map's Refresh button) always
/// reloads and replaces the cached copy.
/// </summary>
public sealed class MapDataCache(IMemoryCache cache)
{
    /// <summary>Same as the dashboard's hole cache (HoleRepository).</summary>
    public static readonly TimeSpan CacheFor = TimeSpan.FromMinutes(5);

    private readonly ConcurrentDictionary<string, SemaphoreSlim> _loads = new();

    public async Task<T> GetAsync<T>(
        string key,
        bool refresh,
        Func<CancellationToken, Task<T>> load,
        CancellationToken cancellationToken)
    {
        if (!refresh && cache.TryGetValue(key, out T? cached) && cached is not null) return cached;

        var gate = _loads.GetOrAdd(key, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync(cancellationToken);
        try
        {
            // Loaded by the request this one waited behind.
            if (!refresh && cache.TryGetValue(key, out cached) && cached is not null) return cached;

            // Not the caller's token: other requests may be waiting on this
            // load, so one closed browser tab must not cancel it for them.
            var value = await load(CancellationToken.None);
            cache.Set(key, value, CacheFor);

            return value;
        }
        finally
        {
            gate.Release();
        }
    }
}
