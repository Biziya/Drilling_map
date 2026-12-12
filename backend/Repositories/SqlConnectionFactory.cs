using Microsoft.Data.SqlClient;

namespace Backend.Repositories;

/// <summary>
/// Opens connections to the drilling database (ConnectionStrings:DefaultConnection),
/// for every repository. Read once at startup so a missing setting fails fast.
/// </summary>
public sealed class SqlConnectionFactory(IConfiguration configuration)
{
    private readonly string _connectionString =
        configuration.GetConnectionString("DefaultConnection")
        ?? throw new InvalidOperationException(
            "Connection string 'DefaultConnection' is not configured. In development use " +
            "user-secrets; in production use a managed identity rather than a " +
            "username and password.");

    /// <summary>An open connection; the caller disposes it.</summary>
    public async Task<SqlConnection> OpenAsync(CancellationToken cancellationToken)
    {
        var connection = new SqlConnection(_connectionString);
        try
        {
            await connection.OpenAsync(cancellationToken);

            return connection;
        }
        catch
        {
            await connection.DisposeAsync();
            throw;
        }
    }
}
