using System.Security.Claims;
using Microsoft.AspNetCore.Authentication.Negotiate;
using Microsoft.AspNetCore.Cors;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

public sealed record AccountAuthentication(bool Negotiate, bool Open = false)
{
    public static AccountAuthentication From(IConfiguration config, bool development)
    {
        var open = string.Equals(config["Authentication:Mode"], "Open", StringComparison.OrdinalIgnoreCase);
        var negotiate = config.GetValue<bool?>("AccountNegotiate") ?? (OperatingSystem.IsWindows() && development);
        return new(negotiate, open);
    }

    /// <summary>
    /// CORS policy for endpoints without their own. Open mode keeps the
    /// credential-free policy every page used before access control; restricted
    /// mode sends Windows credentials everywhere, so one exact origin is needed.
    /// </summary>
    public string DefaultCorsPolicy => Open ? "ReactFrontend" : "Account";

    /// <summary>Restricted mode outside development must name its frontend origin.</summary>
    public void RequireFrontendOrigin(IConfiguration config, bool development)
    {
        if (!Open && !development && string.IsNullOrWhiteSpace(config["AccountFrontendOrigin"]))
            throw new InvalidOperationException(
                "Authentication:Mode is Restricted, so AccountFrontendOrigin must name the site's exact HTTPS origin.");
    }
}

[ApiController]
[Backend.Access.RequirePermission("data.read")]
[Route("api/me")]
[EnableCors("Account")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class AccountController(AccountAuthentication authentication) : ControllerBase
{
    [HttpGet]
    public ActionResult<AccountInfo> Me()
    {
        if (User.Identity is not ClaimsIdentity { IsAuthenticated: true } identity)
        {
            if (authentication.Negotiate) return Challenge(NegotiateDefaults.AuthenticationScheme);
            return Unauthorized();
        }
        if (string.IsNullOrWhiteSpace(identity.Name))
            return Unauthorized();

        var account = identity.Name;
        var separator = account.IndexOf('\\');
        var username = account[(separator + 1)..];
        if (string.IsNullOrWhiteSpace(username)) return Unauthorized();

        var first = identity.FindFirst(ClaimTypes.GivenName)?.Value;
        var last = identity.FindFirst(ClaimTypes.Surname)?.Value;
        var displayName = identity.FindFirst("display_name")?.Value ??
            (first != null && last != null ? $"{first} {last}" : null);

        // An IIS request can reuse a Windows token. Request time is not domain verification time.
        DateTimeOffset? verified = null;
        if (long.TryParse(identity.FindFirst("auth_time")?.Value, out var seconds) &&
            seconds > 0 && seconds <= DateTimeOffset.UtcNow.ToUnixTimeSeconds())
            verified = DateTimeOffset.FromUnixTimeSeconds(seconds);

        return new AccountInfo(username, account, separator > 0 ? account[..separator] : null,
            displayName, verified);
    }
}

public sealed record AccountInfo(string Username, string Account, string? Domain,
    string? DisplayName, DateTimeOffset? LastVerified);
