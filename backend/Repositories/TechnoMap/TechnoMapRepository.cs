using Backend.Models.TechnoMap;
using Dapper;

namespace Backend.Repositories.TechnoMap;

/// <summary>
/// Techno Map drillholes: one row per pyISR_AllData_V2 row, with its deviation.
/// The query is TechnoMap.sql next to this file, embedded in the assembly.
/// </summary>
public sealed class TechnoMapRepository(SqlConnectionFactory connections)
{
    private static readonly string Query = SqlText.Load("TechnoMap.sql");

    public async Task<IReadOnlyList<TechnoMapDto>> GetAllAsync(
        CancellationToken cancellationToken = default)
    {
        await using var connection = await connections.OpenAsync(cancellationToken);

        var command = new CommandDefinition(
            Query,
            cancellationToken: cancellationToken);

        var drillholes = await connection.QueryAsync<TechnoMapDto>(command);

        return drillholes.AsList();
    }
}
