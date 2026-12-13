using System.Security.Claims;
using Backend.Controllers;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

public class AccountTests
{
    private static AccountController Controller(ClaimsIdentity identity)
    {
        var context = new DefaultHttpContext { User = new ClaimsPrincipal(identity) };
        context.Request.Headers["REMOTE_USER"] = @"FAKE\someone";
        return new AccountController { ControllerContext = new() { HttpContext = context } };
    }

    [Fact]
    public void RejectsAnonymousEvenWithANameOrHeader()
    {
        var anonymous = new ClaimsIdentity([new Claim(ClaimTypes.Name, "guest")]);
        Assert.IsType<UnauthorizedResult>(Controller(anonymous).Me().Result);
    }

    [Fact]
    public void UsesTheAuthenticatedAccountAndAuthenticationTime()
    {
        var identity = new ClaimsIdentity([
            new Claim(ClaimTypes.Name, @"DOMAIN\jsmith"),
            new Claim(ClaimTypes.GivenName, "Jane"),
            new Claim(ClaimTypes.Surname, "Smith"),
            new Claim("auth_time", "1704067200")
        ], "Windows");
        var user = Controller(identity).Me().Value!;
        Assert.Equal(@"DOMAIN\jsmith", user.Account);
        Assert.Equal("jsmith", user.Username);
        Assert.Equal("DOMAIN", user.Domain);
        Assert.Equal("Jane Smith", user.DisplayName);
        Assert.Equal(DateTimeOffset.Parse("2024-01-01T00:00:00Z"), user.LastVerified);
    }

    [Fact]
    public void DoesNotInventMissingDomainOrVerification()
    {
        var identity = new ClaimsIdentity([new Claim(ClaimTypes.Name, "jsmith")], "Windows");
        var user = Controller(identity).Me().Value!;
        Assert.Equal("jsmith", user.Username);
        Assert.Null(user.Domain);
        Assert.Null(user.LastVerified);
    }
}
