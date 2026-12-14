using System.Security.Claims;
using Dapper;
using Microsoft.Data.SqlClient;

namespace Backend.Access;

public sealed record WindowsAccount(string Account, string Username, string Domain, string Sid)
{
    public static WindowsAccount? Read(ClaimsPrincipal principal)
    {
        if (principal.Identity is not ClaimsIdentity { IsAuthenticated: true, Name: { } name } identity)
            return null;
        var sid = identity.FindFirst(ClaimTypes.PrimarySid)?.Value;
        var parts = name.Split('\\');
        if (parts.Length != 2 || parts.Any(string.IsNullOrWhiteSpace) ||
            sid is null || !sid.StartsWith("S-1-", StringComparison.Ordinal)) return null;
        return new(name, parts[1].ToLowerInvariant(), parts[0], sid);
    }
}

public sealed class AccessUser
{
    public int Id { get; init; }
    public bool IsActive { get; init; }
    public bool HasAccess { get; init; }
    public bool OfflineAccessAllowed { get; init; }
    public string? DisplayName { get; init; }
    public string? Email { get; init; }
    public string? Department { get; init; }
    public string[] Roles { get; set; } = [];
    public string[] Permissions { get; set; } = [];
    public bool Can(string permission) => IsActive && HasAccess && Permissions.Contains(permission);
}

// Separate application database. The drilling connection is read-only.
public interface IAccessStore
{
    WindowsAccount Identity { get; set; }
    AccessUser User { get; set; }
    DirectoryProfile? Profile { get; }
    Task<AccessUser?> Lookup();
    Task Audit(string action, string result, bool login = false);
}

public sealed class AccessStore(IConfiguration config) : IAccessStore
{
    public WindowsAccount Identity { get; set; } = null!;
    public DirectoryProfile? Profile { get; private set; }
    public AccessUser User { get; set; } = null!;

    private SqlConnection Connection() => new(config.GetConnectionString("Access")
        ?? throw new AccessUnavailableException());

    public async Task<AccessUser?> Lookup()
    {
        var domains = config.GetSection("Authentication:AllowedDomains").Get<string[]>() ?? [];
        if (domains.Length > 0 && !domains.Contains(Identity.Domain, StringComparer.OrdinalIgnoreCase))
            return null;

        if (config["Authentication:LdapHost"] != null)
            Profile = await Task.Run(() => DirectoryProfile.Find(config, Identity.Sid));
        if (Profile?.Disabled == true) return null;
        if (Profile == null && config.GetValue<bool>("Authentication:RequireDirectory"))
            throw new AccessUnavailableException();

        using var db = Connection();
        using var result = await db.QueryMultipleAsync("""
            SELECT Id, IsActive, HasAccess, OfflineAccessAllowed, DisplayName, Department, Email
            FROM [access].Users WHERE WindowsSid = @Sid;
            SELECT DISTINCT r.Name AS RoleName, p.Name AS PermissionName
            FROM [access].Users u
            JOIN [access].UserRoles ur ON ur.UserId = u.Id
            JOIN [access].Roles r ON r.Id = ur.RoleId AND r.IsActive = 1
            JOIN [access].RolePermissions rp ON rp.RoleId = r.Id
            JOIN [access].Permissions p ON p.Id = rp.PermissionId
            WHERE u.WindowsSid = @Sid;
            """, new { Identity.Sid });
        var user = await result.ReadSingleOrDefaultAsync<AccessUser>();
        if (user is null) return null;
        var grants = (await result.ReadAsync<(string Role, string Permission)>()).ToList();
        user.Roles = grants.Select(x => x.Role).Distinct().Order().ToArray();
        user.Permissions = grants.Select(x => x.Permission).Distinct().Order().ToArray();
        return user;
    }

    public async Task Audit(string action, string result, bool login = false)
    {
        using var db = Connection();
        await db.ExecuteAsync("""
            INSERT [access].AuditLogs(UserId, WindowsIdentity, Action, Result)
            VALUES (@Id, @Account, @action, @result);
            IF @login = 1 UPDATE [access].Users SET LastLoginAt = SYSUTCDATETIME() WHERE Id = @Id;
            """, new { Id = User?.Id, Account = Identity?.Account, action, result, login });
    }
}

public sealed class AccessUnavailableException : Exception;
