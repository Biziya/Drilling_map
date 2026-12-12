using Backend.Models.ExplorationMap;
using Dapper;

namespace Backend.Repositories.ExplorationMap;

/// <summary>
/// Exploration Map drillholes: the 2026 SEDIMENT/DEVELOP holes from HOLEDETAILS, with collar, GT and deviation.
/// The query is ExplorationMap.sql next to this file, embedded in the assembly.
/// </summary>
public sealed class ExplorationMapRepository(SqlConnectionFactory connections)
{
    private static readonly string Query = SqlText.Load("ExplorationMap.sql");

    public async Task<IReadOnlyList<ExplorationMapDto>> GetAllAsync(
        CancellationToken cancellationToken = default)
    {
        await using var connection = await connections.OpenAsync(cancellationToken);

        var command = new CommandDefinition(
            Query,
            cancellationToken: cancellationToken);

        var drillholes = await connection.QueryAsync<ExplorationMapDto>(command);

        return drillholes.AsList();
    }
}
