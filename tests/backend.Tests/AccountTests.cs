using System.Security.Claims;
using Backend.Controllers;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authentication.Negotiate;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;

public class AccountTests
{
    private static readonly DateTimeOffset Now = DateTimeOffset.Parse("2026-12-16T08:30:00Z");

    private static AccountController Controller(ClaimsIdentity identity)
    {
        var context = new DefaultHttpContext { User = new ClaimsPrincipal(identity) };
        context.Request.Headers["REMOTE_USER"] = @"FAKE\someone";
        return new AccountController(new ConfigurationBuilder().Build(), NullLogger<AccountController>.Instance,
            new FixedClock(Now))
        {
            ControllerContext = new() { HttpContext = context }
        };
    }

    [Fact]
    public void ChallengesAnonymousRequestsForWindowsCredentials()
    {
        var result = Controller(new ClaimsIdentity()).Me().Result;
        var challenge = Assert.IsType<ChallengeResult>(result);
        Assert.Equal(NegotiateDefaults.AuthenticationScheme, Assert.Single(challenge.AuthenticationSchemes));
    }

    [Fact]
    public void ChallengesAnonymousEvenWithANameOrHeader()
    {
        var anonymous = new ClaimsIdentity([new Claim(ClaimTypes.Name, "guest")]);
        Assert.IsType<ChallengeResult>(Controller(anonymous).Me().Result);
    }

    [Fact]
    public void UsesTheAuthenticatedAccountAndTheTimeOfTheCheck()
    {
        var identity = new ClaimsIdentity([
            new Claim(ClaimTypes.Name, @"DOMAIN\jsmith"),
            new Claim(ClaimTypes.GivenName, "Jane"),
            new Claim(ClaimTypes.Surname, "Smith"),
        ], "Windows");
        var user = Controller(identity).Me().Value!;
        Assert.Equal(@"DOMAIN\jsmith", user.Account);
        Assert.Equal("jsmith", user.Username);
        Assert.Equal("DOMAIN", user.Domain);
        Assert.Equal("Jane Smith", user.DisplayName);
        Assert.Equal(Now, user.LastVerified);
        Assert.True(user.IsVerified);
        Assert.True(user.IsAuthorized);
    }

    [Fact]
    public void DoesNotInventAMissingDomain()
    {
        var identity = new ClaimsIdentity([new Claim(ClaimTypes.Name, "jsmith")], "Windows");
        var user = Controller(identity).Me().Value!;
        Assert.Equal("jsmith", user.Username);
        Assert.Null(user.Domain);
        Assert.Equal(Now, user.LastVerified);
    }

    [Fact]
    public void ACallerClaimingAnAuthenticationTimeDoesNotChangeLastVerified()
    {
        var identity = new ClaimsIdentity([
            new Claim(ClaimTypes.Name, @"DOMAIN\jsmith"),
            new Claim("auth_time", "1704067200")
        ], "Windows");
        Assert.Equal(Now, Controller(identity).Me().Value!.LastVerified);
    }
}

internal sealed class FixedClock(DateTimeOffset now) : TimeProvider
{
    public override DateTimeOffset GetUtcNow() => now;
}
