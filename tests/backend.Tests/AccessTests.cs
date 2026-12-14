using Backend.Access;
using Backend.Controllers;
using System.Security.Claims;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;

public class AccessTests
{
    static readonly ClaimsPrincipal Principal = new(new ClaimsIdentity([
        new Claim(ClaimTypes.Name, @"DOMAIN\Jane"),
        new Claim(ClaimTypes.PrimarySid, "S-1-5-21-100")
    ], "Windows"));

    [Fact]
    public void RequiresTrustedIdentityAndSid()
    {
        Assert.Null(WindowsAccount.Read(new ClaimsPrincipal()));
        Assert.Null(WindowsAccount.Read(new ClaimsPrincipal(new ClaimsIdentity(
            [new Claim(ClaimTypes.Name, @"DOMAIN\Jane")], "Windows"))));
        var user = WindowsAccount.Read(Principal)!;
        Assert.Equal("jane", user.Username);
        Assert.Equal("DOMAIN", user.Domain);
    }

    [Theory]
    [InlineData(false, true, "Administrator", "data.read", false)]
    [InlineData(true, false, "Administrator", "data.read", false)]
    [InlineData(true, true, "Administrator", "users.manage", false)]
    [InlineData(true, true, "Viewer", "data.read", true)]
    [InlineData(true, true, "Standard User", "data.read", true)]
    [InlineData(true, true, "Administrator", "data.read", true)]
    public void RequiresExplicitPermission(bool active, bool allowed, string role, string permission, bool expected)
    {
        var access = new AccessUser { IsActive = active, HasAccess = allowed, Roles = [role], Permissions = [permission] };
        Assert.Equal(expected, access.Can("data.read"));
    }

    [Fact]
    public async Task AnonymousApiCallCannotUseForgedHeaders()
    {
        var ctx = new DefaultHttpContext();
        ctx.Request.Headers["REMOTE_USER"] = @"DOMAIN\Jane";
        await new AccessGate(_ => throw new Exception("Reached protected handler"))
            .InvokeAsync(ctx, new AccessStore(new ConfigurationBuilder().Build()), new(false));
        Assert.Equal(401, ctx.Response.StatusCode);
        Assert.Equal("no-store", ctx.Response.Headers.CacheControl);
    }

    [Fact]
    public void GrantIsSignedAndRestrictedToMapReads()
    {
        using var key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var grant = OfflineGrant.Create(key, 42, "jane", "DOMAIN", DateTimeOffset.UtcNow, 24);
        var payload = Convert.FromBase64String(grant.Payload);
        var signature = Convert.FromBase64String(grant.Signature);
        Assert.True(key.VerifyData(payload, signature, HashAlgorithmName.SHA256));
        Assert.Contains("data.read", System.Text.Encoding.UTF8.GetString(payload));
        payload[1] ^= 1;
        Assert.False(key.VerifyData(payload, signature, HashAlgorithmName.SHA256));
    }
}
