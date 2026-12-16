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
    public async Task OpenModeAllowsAnonymousDataAndActionsWithoutSql()
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Authentication:Mode"] = "Open"
        }).Build();
        var access = AccountAuthentication.From(config, false);
        var ctx = new DefaultHttpContext();
        ctx.SetEndpoint(new Endpoint(null, new EndpointMetadataCollection(new RequirePermissionAttribute("data.read")), "map"));
        var reached = false;
        await new AccessGate(_ => { reached = true; return Task.CompletedTask; })
            .InvokeAsync(ctx, new AccessStore(config), access);
        Assert.True(reached);
        var controller = new AuthenticationController(new AccessStore(config), config, access)
        {
            ControllerContext = new() { HttpContext = ctx }
        };
        var open = Assert.IsType<Microsoft.AspNetCore.Mvc.OkObjectResult>(await controller.Me());
        var json = System.Text.Json.JsonSerializer.SerializeToElement(open.Value);
        Assert.True(json.GetProperty("openAccess").GetBoolean());
        Assert.False(json.GetProperty("isAuthenticated").GetBoolean());
        ctx.User = Principal;
        var signedIn = Assert.IsType<Microsoft.AspNetCore.Mvc.OkObjectResult>(await controller.Me());
        json = System.Text.Json.JsonSerializer.SerializeToElement(signedIn.Value);
        Assert.Equal("jane", json.GetProperty("user").GetProperty("username").GetString());
        ctx.Request.Headers["X-Drilling-Action"] = "1";
        ctx.Request.Headers["X-Access-User"] = "0";
        Assert.IsType<Microsoft.AspNetCore.Mvc.NoContentResult>(await controller.ActionRequest("export-table"));
    }

    static AccountAuthentication ModeOf(string? mode, string? origin = null) =>
        AccountAuthentication.From(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Authentication:Mode"] = mode, ["AccountFrontendOrigin"] = origin
        }).Build(), false);

    static IConfiguration OriginConfig(string? origin) => new ConfigurationBuilder()
        .AddInMemoryCollection(new Dictionary<string, string?> { ["AccountFrontendOrigin"] = origin }).Build();

    [Fact]
    public void OpenModeKeepsTheCredentialFreeCorsPolicy()
    {
        Assert.Equal("ReactFrontend", ModeOf("Open").DefaultCorsPolicy);
        Assert.Equal("Account", ModeOf("Restricted").DefaultCorsPolicy);
        // A missing or unknown mode is restricted, never open.
        Assert.Equal("Account", ModeOf(null).DefaultCorsPolicy);
        Assert.Equal("Account", ModeOf("Opn").DefaultCorsPolicy);
    }

    [Fact]
    public void RestrictedProductionNeedsAnExplicitFrontendOrigin()
    {
        var restricted = ModeOf("Restricted");
        Assert.Throws<InvalidOperationException>(() => restricted.RequireFrontendOrigin(OriginConfig(null), development: false));
        Assert.Throws<InvalidOperationException>(() => restricted.RequireFrontendOrigin(OriginConfig(" "), development: false));
        restricted.RequireFrontendOrigin(OriginConfig("https://drilling.example"), development: false);
        restricted.RequireFrontendOrigin(OriginConfig(null), development: true);
        ModeOf("Open").RequireFrontendOrigin(OriginConfig(null), development: false);
    }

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

    private sealed class FixtureStore(AccessUser? user) : IAccessStore
    {
        public WindowsAccount Identity { get; set; } = null!;
        public AccessUser User { get; set; } = null!;
        public DirectoryProfile? Profile => null;
        public string? Event { get; private set; }
        public Task<AccessUser?> Lookup() => Task.FromResult(user);
        public Task Audit(string action, string result, bool login = false)
        {
            Event = action + "/" + result;
            return Task.CompletedTask;
        }
    }

    [Theory]
    [InlineData(false, true, null, 403)]
    [InlineData(true, false, null, 403)]
    [InlineData(true, true, "9", 409)]
    [InlineData(true, true, "7", 200)]
    public async Task ProtectedEndpointChecksIdentityOnEveryRequest(bool known, bool enabled, string? expected, int status)
    {
        var ctx = new DefaultHttpContext { User = Principal };
        ctx.SetEndpoint(new Endpoint(null, new EndpointMetadataCollection(new RequirePermissionAttribute("data.read")), "test"));
        if (expected != null) ctx.Request.Headers["X-Access-User"] = expected;
        var store = new FixtureStore(known ? new AccessUser
        {
            Id = 7, IsActive = enabled, HasAccess = true, Permissions = ["data.read"]
        } : null);
        var reached = false;
        await new AccessGate(_ => { reached = true; return Task.CompletedTask; }).InvokeAsync(ctx, store, new(false));
        Assert.Equal(status, ctx.Response.StatusCode);
        Assert.Equal(status == 200, reached);
        Assert.Equal("jane", store.Identity.Username);
        if (!reached) Assert.NotNull(store.Event);
    }

    [Fact]
    public async Task OptionalDirectoryOutageDoesNotBlockAuthorizedUsersAndActionsFailClosed()
    {
        var store = new FixtureStore(null)
        {
            User = new AccessUser { Id = 7, HasAccess = true, IsActive = true, Permissions = ["data.read"] },
            Identity = WindowsAccount.Read(Principal)!
        };
        var ctx = new DefaultHttpContext { User = Principal };
        var controller = new AuthenticationController(store, new ConfigurationBuilder().Build(), new(false))
        {
            ControllerContext = new() { HttpContext = ctx }
        };
        Assert.IsType<Microsoft.AspNetCore.Mvc.OkObjectResult>(await controller.Me());
        Assert.Equal("Authentication/Success", store.Event);
        await controller.ActionRequest("export-table");
        Assert.Equal("Authentication/Success", store.Event);
        ctx.Request.Headers["X-Drilling-Action"] = "1";
        ctx.Request.Headers["X-Access-User"] = "7";
        await controller.ActionRequest("export-table");
        Assert.Equal("export-table/Denied", store.Event);
        store.User.Permissions = ["data.read", "data.upload"];
        await controller.ActionRequest("import-hexagons");
        Assert.Equal("import-hexagons/Authorized", store.Event);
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
