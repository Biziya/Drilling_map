using Backend.Models.ExplorationMap;
using Dapper;
using Microsoft.Extensions.Options;

namespace Backend.Repositories.ExplorationMap;

/// <summary>
/// Exploration Map drillholes: the SEDIMENT/DEVELOP holes of ExplorationMap:Year from HOLEDETAILS,
/// with collar, GT and deviation. The query is ExplorationMap.sql next to this file, embedded in the assembly.
/// </summary>
public sealed class ExplorationMapRepository(SqlConnectionFactory connections, IOptions<ExplorationMapOptions> options)
{
    private static readonly string Query = SqlText.Load("ExplorationMap.sql");

    public async Task<IReadOnlyList<ExplorationMapDto>> GetAllAsync(
        CancellationToken cancellationToken = default)
    {
        await using var connection = await connections.OpenAsync(cancellationToken);

        var command = new CommandDefinition(
            Query,
            new { options.Value.Year },
            cancellationToken: cancellationToken);

        var drillholes = await connection.QueryAsync<ExplorationMapDto>(command);

        return drillholes.AsList();
    }
}
