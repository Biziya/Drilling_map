using System.ComponentModel.DataAnnotations;

namespace Backend.Models.ExplorationMap;

/// <summary>
/// Which drilling year the Exploration Map shows (ExplorationMap:Year in
/// appsettings.json). ExplorationMap.sql keeps holes with a collar dated in
/// this year, or with no usable collar date, and returns it as Year.
/// </summary>
public sealed class ExplorationMapOptions
{
    public const string Section = "ExplorationMap";

    [Range(2000, 2100)] public int Year { get; init; } = 2026;
}
