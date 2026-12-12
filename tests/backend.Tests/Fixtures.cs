using Backend.Models.Dashboard;
using Backend.Repositories;
using Backend.Repositories.Dashboard;
using Backend.Services;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace Backend.Tests;

/// <summary>
/// Builds a DrillingService over fixed holes, with no database.
///
/// HoleRepository caches each year under "holes:{year}" in QueryCache.
/// Filling that cache entry first means the repository returns the fixture
/// and never opens a SQL connection, so the service runs unchanged.
/// </summary>
internal static class Fixtures
{
    /// <summary>The Campaigns section of the real backend/appsettings.json.</summary>
    public static CampaignOptions Campaigns { get; } = LoadCampaigns();

    private static CampaignOptions LoadCampaigns()
    {
        var configuration = new ConfigurationBuilder()
            .SetBasePath(AppContext.BaseDirectory)
            .AddJsonFile("appsettings.json")
            .Build();

        return configuration.GetSection(CampaignOptions.Section).Get<CampaignOptions>()
               ?? throw new InvalidOperationException("No Campaigns section in appsettings.json.");
    }

    public static DrillingService ServiceWith(IReadOnlyDictionary<int, IReadOnlyList<Hole>> holesByYear)
    {
        var cache = new MemoryCache(new MemoryCacheOptions());
        foreach (var (year, holes) in holesByYear)
            cache.Set($"holes:{year}", holes);

        // Never used: every year the tests ask for is already cached.
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:DefaultConnection"] = "Server=unused-in-tests",
            })
            .Build();

        var repository = new HoleRepository(
            new SqlConnectionFactory(configuration),
            Options.Create(Campaigns),
            Options.Create(new SourceTableOptions()),
            new QueryCache(cache),
            NullLogger<HoleRepository>.Instance);

        return new DrillingService(repository, Options.Create(Campaigns));
    }

    public static Hole Hole(
        string id,
        string purpose,
        string status,
        string date,
        decimal? core = null,
        decimal? destructive = null,
        string? rig = null,
        decimal? recovery = null,
        decimal? deviation = null,
        string? drillPurpose = null) => new()
    {
        HoleId = id,
        HolePurpose = purpose,
        HoleStatus = status,
        StartingDate = DateTime.Parse(date, System.Globalization.CultureInfo.InvariantCulture),
        CoreLengthM = core,
        DestructiveLengthM = destructive,
        RigNumber = rig,
        TotalRecoveryPct = recovery,
        DeviationMaxPct = deviation,
        DrillPurpose = drillPurpose,
    };
}
