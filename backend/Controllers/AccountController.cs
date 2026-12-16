using System.Security.Claims;
using Backend.Auth;
using Microsoft.AspNetCore.Authentication.Negotiate;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Backend.Controllers;

// Anonymous on purpose: it challenges by itself, and answers 200 even for a
// user outside Auth:AllowedGroups, so the website can say who was refused.
[AllowAnonymous]
[ApiController]
[Route("api/me")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class AccountController(IConfiguration configuration, ILogger<AccountController> logger,
    TimeProvider clock) : ControllerBase
{
    [HttpGet]
    public ActionResult<AccountInfo> Me()
    {
        // 401 + WWW-Authenticate: Negotiate; browsers then authenticate
        // automatically for localhost / Local intranet sites.
        if (User.Identity is not ClaimsIdentity { IsAuthenticated: true } identity ||
            string.IsNullOrWhiteSpace(identity.Name))
            return Challenge(NegotiateDefaults.AuthenticationScheme);

        var account = identity.Name;
        var separator = account.IndexOf('\\');
        var username = account[(separator + 1)..];
        if (string.IsNullOrWhiteSpace(username)) return Unauthorized();

        var first = identity.FindFirst(ClaimTypes.GivenName)?.Value;
        var last = identity.FindFirst(ClaimTypes.Surname)?.Value;
        var displayName = identity.FindFirst("display_name")?.Value ??
            (first != null && last != null ? $"{first} {last}" : null);

        // The moment this request's Windows sign-in was accepted and the group
        // checked (UTC). It is not the Windows logon time.
        var verified = clock.GetUtcNow();
        var isAuthorized = AllowedGroupAccess.IsAllowed(User, configuration.GetAllowedGroups(), logger);

        return new AccountInfo(username, account, separator > 0 ? account[..separator] : null,
            displayName, verified, IsVerified: true, isAuthorized);
    }
}

/// <param name="LastVerified">UTC time the API verified this sign-in and checked the groups (this request).</param>
/// <param name="IsVerified">The Windows sign-in was proven. Always true: an unproven caller gets 401 instead.</param>
/// <param name="IsAuthorized">Whether this user may use the website (in one of Auth:AllowedGroups).</param>
public sealed record AccountInfo(string Username, string Account, string? Domain,
    string? DisplayName, DateTimeOffset LastVerified, bool IsVerified, bool IsAuthorized);
