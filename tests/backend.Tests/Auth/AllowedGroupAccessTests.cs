using System.Net;
using System.Security.Claims;
using System.Text.Json.Nodes;
using Backend.Auth;
using Backend.Models.ExplorationMap;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Backend.Tests.Auth;

public sealed class AllowedGroupAccessTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string Group = @"BDOM\DrillingMap_Users";
    private const string SecondGroup = @"BDOM\Bek-Test-Group";

    [Fact]
    public void NoGroupConfiguredAllowsEveryone()
    {
        Assert.True(AllowedGroupAccess.IsAllowed(new ClaimsPrincipal(), []));
        Assert.True(AllowedGroupAccess.IsAllowed(null, ["  "]));
    }

    [Fact]
    public void MemberOfAnyConfiguredGroupIsAllowed()
    {
        var secondGroupMember = Windows(@"BDOM\bek", SecondGroup);
        var outsider = Windows(@"BDOM\other", @"BDOM\Someone_Else");

        Assert.True(AllowedGroupAccess.IsAllowed(secondGroupMember, [Group, SecondGroup]));
        Assert.False(AllowedGroupAccess.IsAllowed(outsider, [Group, SecondGroup]));
    }

    [Fact]
    public void GroupConfiguredRequiresAnAuthenticatedMember()
    {
        var anonymous = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Role, Group)]));

        Assert.True(AllowedGroupAccess.IsAllowed(Windows(@"BDOM\jsmith", Group), [Group]));
        Assert.False(AllowedGroupAccess.IsAllowed(Windows(@"BDOM\other"), [Group]));
        Assert.False(AllowedGroupAccess.IsAllowed(anonymous, [Group]));
    }

    [Fact]
    public void ConfiguredGroupsAreTrimmedWithoutBlanksOrDuplicates()
    {
        var configuration = Settings(
            ($"{AuthConfiguration.AllowedGroupsKey}:0", $" {Group} "),
            ($"{AuthConfiguration.AllowedGroupsKey}:1", ""),
            ($"{AuthConfiguration.AllowedGroupsKey}:2", SecondGroup),
            ($"{AuthConfiguration.AllowedGroupsKey}:3", Group.ToLowerInvariant()));

        Assert.Equal([Group, SecondGroup], configuration.GetAllowedGroups());
    }

    [Fact]
    public void DotPrefixMeansALocalGroupOnThisComputer()
    {
        var localGroup = $@"{Environment.MachineName}\Bek-Test-Group";
        var configuration = Settings(
            ($"{AuthConfiguration.AllowedGroupsKey}:0", @" .\Bek-Test-Group "),
            ($"{AuthConfiguration.AllowedGroupsKey}:1", localGroup.ToLowerInvariant()),
            ($"{AuthConfiguration.AllowedGroupsKey}:2", Group));

        Assert.Equal([localGroup, Group], configuration.GetAllowedGroups());
    }

    [Fact]
    public void NoKeysMeansNoGroups()
    {
        Assert.Empty(new ConfigurationBuilder().Build().GetAllowedGroups());
    }

    // The decision table in backend/Auth/README.md, route by route.
    [Theory]
    [InlineData("/api/health", null, null, HttpStatusCode.OK)]
    [InlineData("/api/me", null, null, HttpStatusCode.Unauthorized)]
    [InlineData("/api/exploration-map", null, null, HttpStatusCode.Unauthorized)]
    [InlineData("/api/techno-map", null, null, HttpStatusCode.Unauthorized)]
    [InlineData("/api/Dashboard/Filters?year=2026", null, null, HttpStatusCode.Unauthorized)]
    [InlineData("/api/exploration-map", @"BDOM\other", @"BDOM\Someone_Else", HttpStatusCode.Forbidden)]
    [InlineData("/api/techno-map", @"BDOM\other", @"BDOM\Someone_Else", HttpStatusCode.Forbidden)]
    [InlineData("/api/Dashboard/Filters?year=2026", @"BDOM\other", null, HttpStatusCode.Forbidden)]
    [InlineData("/api/exploration-map", @"BDOM\jsmith", Group, HttpStatusCode.OK)]
    [InlineData("/api/exploration-map", @"BDOM\bek", @"BDOM\Other, " + SecondGroup, HttpStatusCode.OK)]
    public async Task EachRouteFollowsTheDecisionTable(string path, string? user, string? groups, HttpStatusCode expected)
    {
        var response = await Send([Group, SecondGroup], path, user, groups);

        Assert.Equal(expected, response.StatusCode);
    }

    [Fact]
    public async Task NoGroupConfiguredKeepsDataRoutesOpen()
    {
        var response = await Send([], "/api/exploration-map", userName: null, groups: null);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Theory]
    [InlineData(Group, true)]
    [InlineData(@"BDOM\Someone_Else", false)]
    public async Task AccountReportsWhetherTheUserIsAuthorized(string userGroups, bool expected)
    {
        var response = await Send([Group], "/api/me", @"BDOM\jsmith", userGroups);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = JsonNode.Parse(await response.Content.ReadAsStringAsync())!;
        Assert.Equal(@"BDOM\jsmith", body["account"]!.GetValue<string>());
        Assert.Equal("jsmith", body["username"]!.GetValue<string>());
        Assert.Equal("BDOM", body["domain"]!.GetValue<string>());
        Assert.True(body["isVerified"]!.GetValue<bool>());
        var verified = DateTimeOffset.Parse(body["lastVerified"]!.GetValue<string>());
        Assert.InRange(DateTimeOffset.UtcNow - verified, TimeSpan.Zero, TimeSpan.FromMinutes(1));
        Assert.Equal(expected, body["isAuthorized"]!.GetValue<bool>());
    }

    [Fact]
    public async Task AccountReportsAuthorizedWhenNoGroupIsConfigured()
    {
        var response = await Send([], "/api/me", @"BDOM\jsmith", groups: null);

        var body = JsonNode.Parse(await response.Content.ReadAsStringAsync())!;
        Assert.True(body["isAuthorized"]!.GetValue<bool>());
    }

    [Fact]
    public async Task TheFrontendOriginMaySendWindowsCredentials()
    {
        var client = Client([Group]);
        var request = new HttpRequestMessage(HttpMethod.Options, "/api/exploration-map");
        request.Headers.Add("Origin", "http://localhost:5173");
        request.Headers.Add("Access-Control-Request-Method", "GET");

        var response = await client.SendAsync(request);

        Assert.Equal("http://localhost:5173", Assert.Single(response.Headers.GetValues("Access-Control-Allow-Origin")));
        Assert.Equal("true", Assert.Single(response.Headers.GetValues("Access-Control-Allow-Credentials")));
    }

    [Fact]
    public async Task AnotherOriginGetsNoCorsHeaders()
    {
        var client = Client([Group]);
        var request = new HttpRequestMessage(HttpMethod.Options, "/api/exploration-map");
        request.Headers.Add("Origin", "http://evil.example");
        request.Headers.Add("Access-Control-Request-Method", "GET");

        var response = await client.SendAsync(request);

        Assert.False(response.Headers.Contains("Access-Control-Allow-Origin"));
    }

    private static ClaimsPrincipal Windows(string name, params string[] groups) =>
        new(new ClaimsIdentity(
            [new Claim(ClaimTypes.Name, name), .. groups.Select(group => new Claim(ClaimTypes.Role, group))],
            "Windows"));

    private static IConfiguration Settings(params (string Key, string? Value)[] values) =>
        new ConfigurationBuilder()
            .AddInMemoryCollection(values.Select(pair => new KeyValuePair<string, string?>(pair.Key, pair.Value)))
            .Build();

    private HttpClient Client(string[] allowedGroups)
    {
        var app = factory.WithWebHostBuilder(builder =>
        {
            // Development's blank entry switches the check off; position 0 replaces it.
            builder.UseSetting($"{AuthConfiguration.AllowedGroupsKey}:0", "");
            for (var index = 0; index < allowedGroups.Length; index++)
            {
                builder.UseSetting($"{AuthConfiguration.AllowedGroupsKey}:{index}", allowedGroups[index]);
            }
        });

        // A cached copy stands in for the database, which tests cannot reach.
        app.Services.GetRequiredService<IMemoryCache>()
            .Set("map:exploration", (IReadOnlyList<ExplorationMapDto>)[]);

        return app.CreateClient();
    }

    private Task<HttpResponseMessage> Send(string[] allowedGroups, string path, string? userName, string? groups)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, path);

        if (userName is not null)
        {
            request.Headers.Add(TestAuthHandler.UserHeader, userName);
        }

        if (groups is not null)
        {
            request.Headers.Add(TestAuthHandler.GroupsHeader, groups);
        }

        return Client(allowedGroups).SendAsync(request);
    }
}
