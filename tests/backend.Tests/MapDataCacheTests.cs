using Backend.Services;
using Microsoft.Extensions.Caching.Memory;

namespace Backend.Tests;

public class MapDataCacheTests
{
    private static MapDataCache NewCache() => new(new MemoryCache(new MemoryCacheOptions()));

    [Fact]
    public async Task Serves_the_cached_copy_until_it_expires()
    {
        var cache = NewCache();
        var loads = 0;
        Task<int> Load(CancellationToken _) => Task.FromResult(++loads);

        Assert.Equal(1, await cache.GetAsync("map:x", false, Load, default));
        Assert.Equal(1, await cache.GetAsync("map:x", false, Load, default));
        Assert.Equal(1, loads);
    }

    [Fact]
    public async Task Refresh_reloads_and_replaces_the_cached_copy()
    {
        var cache = NewCache();
        var loads = 0;
        Task<int> Load(CancellationToken _) => Task.FromResult(++loads);

        await cache.GetAsync("map:x", false, Load, default);

        Assert.Equal(2, await cache.GetAsync("map:x", true, Load, default));
        Assert.Equal(2, await cache.GetAsync("map:x", false, Load, default));
    }

    [Fact]
    public async Task Requests_during_a_load_share_it()
    {
        var cache = NewCache();
        var loads = 0;
        var release = new TaskCompletionSource();
        async Task<int> SlowLoad(CancellationToken _)
        {
            Interlocked.Increment(ref loads);
            await release.Task;
            return 42;
        }

        var requests = Enumerable.Range(0, 5)
            .Select(_ => cache.GetAsync("map:x", false, SlowLoad, default))
            .ToList();
        release.SetResult();

        Assert.All(await Task.WhenAll(requests), value => Assert.Equal(42, value));
        Assert.Equal(1, loads);
    }

    [Fact]
    public async Task Keeps_each_map_apart()
    {
        var cache = NewCache();

        await cache.GetAsync("map:exploration", false, _ => Task.FromResult("exploration"), default);

        Assert.Equal("techno", await cache.GetAsync("map:techno", false, _ => Task.FromResult("techno"), default));
    }

    [Fact]
    public async Task A_cancelled_caller_does_not_cancel_the_load()
    {
        var cache = NewCache();
        CancellationToken seen = default;
        Task<int> Load(CancellationToken token)
        {
            seen = token;
            return Task.FromResult(1);
        }

        using var cts = new CancellationTokenSource();
        await cache.GetAsync("map:x", false, Load, cts.Token);

        Assert.False(seen.CanBeCanceled);
    }
}
