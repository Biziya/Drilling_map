using System.Collections.Concurrent;
using Microsoft.Extensions.Caching.Memory;

namespace Backend.Services;

/// <summary>
/// Keeps each query's result for a few minutes: the two map datasets
/// ("map:exploration", "map:techno") and the dashboard's holes per year
/// ("holes:{year}"). The queries take seconds and the source refreshes at
/// most daily, so re-running them on every request only made people wait.
///
/// Requests that arrive while a load is running wait for that load instead
/// of starting their own query: a dashboard page sends five or six at once.
/// A refresh (the map's Refresh button) always reloads and replaces the
/// cached copy.
/// </summary>
public sealed class QueryCache(IMemoryCache cache)
{
    /// <summary>The source refreshes at most daily, so five minutes is already far fresher than the data.</summary>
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
