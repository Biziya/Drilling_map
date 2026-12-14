using System.Security.Cryptography;
using System.Text.Json;
using Backend.Access;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

public sealed record OfflineGrant(string Payload, string Signature)
{
    public static OfflineGrant Create(ECDsa key, int id, string username, string domain, DateTimeOffset now, int hours)
    {
        var payload = JsonSerializer.SerializeToUtf8Bytes(new
        {
            audience = "drilling-map/v1", id, username, domain, authenticatedAt = now,
            offlineValidUntil = now.AddHours(hours), permissions = new[] { "data.read" }
        });
        return new(Convert.ToBase64String(payload),
            Convert.ToBase64String(key.SignData(payload, HashAlgorithmName.SHA256)));
    }
}

[ApiController]
[Backend.Access.RequirePermission("data.read")]
[Route("api/auth")]
public sealed class AuthenticationController(IAccessStore store, IConfiguration config, AccountAuthentication access) : ControllerBase
{
    private IActionResult OpenAccount()
    {
        var identity = WindowsAccount.Read(User);
        var groups = config.GetSection("Authentication:Groups").GetChildren()
            .Where(group => identity != null && (group.GetSection("Members").Get<string[]>() ?? [])
                .Contains(identity.Account, StringComparer.OrdinalIgnoreCase))
            .Select(group => group.Key).ToArray();
        return Ok(new
        {
            openAccess = true, hasAccess = true, isAuthenticated = identity != null,
            user = identity == null ? null : new
            {
                username = identity.Username, domain = identity.Domain, windowsIdentity = identity.Account,
                displayName = User.FindFirst("display_name")?.Value
            },
            roles = groups, permissions = new[] { "data.read", "data.upload", "data.export" },
            authenticatedAt = identity == null ? (DateTimeOffset?)null : DateTimeOffset.UtcNow,
            offlineAccessAllowed = false
        });
    }

    [HttpGet("me")]
    public async Task<IActionResult> Me()
    {
        if (access.Open) return OpenAccount();
        var user = store.User;
        var identity = store.Identity;
        var profile = store.Profile;
        var settings = config.GetSection("Authentication");
        var now = DateTimeOffset.UtcNow;
        var hours = Math.Clamp(settings.GetValue("OfflineAccessDurationHours", 24), 1, 168);
        OfflineGrant? grant = null;
        if (user.OfflineAccessAllowed && settings.GetValue<bool>("OfflineAccessEnabled") &&
            settings.GetValue<bool>("ManagedSingleUser") && settings["SigningKeyPath"] is { Length: > 0 } path)
        {
            using var key = ECDsa.Create();
            key.ImportFromPem(await System.IO.File.ReadAllTextAsync(path));
            grant = OfflineGrant.Create(key, user.Id, identity.Username, identity.Domain, now, hours);
        }
        await store.Audit("Authentication", "Success", true);
        return Ok(new
        {
            isAuthenticated = true, hasAccess = true, identitySource = "Windows",
            user = new
            {
                user.Id, identity.Username, identity.Domain, windowsIdentity = identity.Account,
                displayName = profile?.DisplayName ?? user.DisplayName ?? User.FindFirst("display_name")?.Value,
                fullName = profile?.FullName, email = profile?.Email ?? user.Email,
                department = profile?.Department ?? user.Department, jobTitle = profile?.JobTitle,
                employeeId = profile?.EmployeeId, user.IsActive
            },
            user.Roles, user.Permissions, authenticatedAt = now,
            revalidationIntervalMinutes = Math.Clamp(settings.GetValue("RevalidationIntervalMinutes", 15), 1, 60),
            offlineAccessAllowed = grant != null,
            offlineValidUntil = grant == null ? (DateTimeOffset?)null : now.AddHours(hours),
            offlineGrant = grant
        });
    }

    // Custom header forces CORS preflight. No cookie-only form submission is accepted.
    [HttpPost("actions/{actionName}")]
    public async Task<IActionResult> ActionRequest(string actionName)
    {
        if (Request.Headers["X-Drilling-Action"].ToString() != "1" ||
            !Request.Headers.ContainsKey("X-Access-User")) return Problem(statusCode: 400);
        var required = actionName switch
        {
            "export-map" or "export-table" => "data.export",
            "import-hexagons" => "data.upload",
            "offline-restored" or "offline-expired" or "offline-started" or "account-changed" => "data.read",
            _ => null
        };
        if (required == null) return Problem(statusCode: 400);
        if (access.Open) return NoContent();
        var allowed = store.User.Can(required);
        var clientReport = required == "data.read";
        await store.Audit(actionName, !allowed ? "Denied" : clientReport ? "Client reported" : "Authorized");
        if (!allowed) return Problem(statusCode: 403);
        return NoContent();
    }
}
