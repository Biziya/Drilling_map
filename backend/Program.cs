using Backend.Repositories;
using Backend.Repositories.ExplorationMap;
using Backend.Repositories.TechnoMap;
using Backend.Repositories.Dashboard;
using Backend.Models.Dashboard;
using Backend.Models.ExplorationMap;
using Backend.Services;
using Backend.Auth;
using Microsoft.AspNetCore.Authentication.Negotiate;
using Microsoft.AspNetCore.Authorization;
using Dapper;

var builder = WebApplication.CreateBuilder(args);

DefaultTypeMap.MatchNamesWithUnderscores = true;

builder.Services.AddControllers();
builder.Services.AddSwaggerGen();

// Windows Integrated Authentication (Kerberos, or NTLM). Under IIS the
// Negotiate handler hands the work to IIS Windows Authentication.
builder.Services
    .AddAuthentication(NegotiateDefaults.AuthenticationScheme)
    .AddNegotiate();

// Every endpoint not marked AllowAnonymous (/api/health, /api/me) needs a
// Windows user in one of Auth:AllowedGroups when groups are configured:
// anonymous calls get 401 + WWW-Authenticate: Negotiate, and a signed-in user
// in none of the groups gets 403. Read when the options are built, so test
// settings apply. See Auth/README.md.
builder.Services
    .AddOptions<AuthorizationOptions>()
    .Configure<IConfiguration>((options, configuration) =>
    {
        var allowedGroups = configuration.GetAllowedGroups();

        if (allowedGroups.Count == 0)
        {
            return;
        }

        options.FallbackPolicy = new AuthorizationPolicyBuilder()
            .RequireAuthenticatedUser()
            .RequireAssertion(context => AllowedGroupAccess.IsAllowed(
                context.User,
                allowedGroups,
                (context.Resource as HttpContext)?.RequestServices
                    .GetService<ILoggerFactory>()?.CreateLogger(typeof(AllowedGroupAccess))))
            .Build();
    });

// Singleton: it only holds the connection string.
builder.Services.AddSingleton<SqlConnectionFactory>();
builder.Services.AddScoped<ExplorationMapRepository>();

// The year the Exploration Map shows (ExplorationMap.sql @Year).
builder.Services
    .AddOptions<ExplorationMapOptions>()
    .Bind(builder.Configuration.GetSection(ExplorationMapOptions.Section))
    .ValidateDataAnnotations()
    .ValidateOnStart();
builder.Services.AddScoped<TechnoMapRepository>();

builder.Services
    .AddOptions<CampaignOptions>()
    .Bind(builder.Configuration.GetSection(CampaignOptions.Section))
    .ValidateDataAnnotations()
    .ValidateOnStart();

// Which table to read. Kept apart from Campaigns because it changes for other reasons.
builder.Services
    .AddOptions<SourceTableOptions>()
    .Bind(builder.Configuration.GetSection(SourceTableOptions.Section))
    .ValidateDataAnnotations()
    .ValidateOnStart();

builder.Services.AddMemoryCache();
// The clock /api/me reports as lastVerified; tests swap it for a fixed one.
builder.Services.AddSingleton(TimeProvider.System);
// Singleton: it holds the per-query load locks that every request shares.
builder.Services.AddSingleton<QueryCache>();
builder.Services.AddScoped<HoleRepository>();
builder.Services.AddScoped<DrillingService>();

// Every call carries Windows credentials, and a browser sends them to another
// origin only when the API names that origin: AllowAnyOrigin cannot be used.
var frontendOrigin = builder.Configuration[AuthConfiguration.FrontendOriginKey];
if (builder.Environment.IsDevelopment()) frontendOrigin ??= "http://localhost:5173";

builder.Services.AddCors(options =>
    options.AddDefaultPolicy(policy =>
    {
        if (!string.IsNullOrWhiteSpace(frontendOrigin))
        {
            policy
                .WithOrigins(frontendOrigin)
                .AllowAnyHeader()
                .AllowAnyMethod()
                .AllowCredentials();
        }
    }));

var app = builder.Build();

// Website access by AD group. Empty is fine for local development, but outside
// it every Windows user could use the website.
var allowedGroups = app.Configuration.GetAllowedGroups();

if (allowedGroups.Count > 0)
{
    app.Logger.LogInformation(
        "Website access limited to members of any of these AD groups: {AllowedGroups}",
        string.Join(", ", allowedGroups));
}
else if (app.Environment.IsDevelopment())
{
    app.Logger.LogWarning("{Key} is empty: AD group access check is off.", AuthConfiguration.AllowedGroupsKey);
}
else
{
    app.Logger.LogError(
        "{Key} is empty: AD group access check is OFF, so any user can use the website. Add the allowed groups, e.g. [\"BDOM\\\\DrillingMap_Users\"].",
        AuthConfiguration.AllowedGroupsKey);
}

if (string.IsNullOrWhiteSpace(frontendOrigin))
{
    app.Logger.LogError(
        "{Key} is empty: browsers on another origin cannot call the API. Set it to the site's origin, e.g. http://10.27.27.140:<port>.",
        AuthConfiguration.FrontendOriginKey);
}

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();

    app.UseSwaggerUI(options =>
    {
        options.SwaggerEndpoint(
            "/swagger/v1/swagger.json",
            "Drilling Maps API v1");

        options.DocumentTitle = "Drilling Maps API";
    });
}
app.UseCors();
app.UseAuthentication();
app.UseAuthorization();

// Liveness probe for the frontend's Online/Offline indicator. Deliberately
// does not touch the database: it answers "is the API up?". Anonymous, so the
// indicator works before Windows sign-in.
app.MapGet("/api/health", () => Results.Ok()).AllowAnonymous();

app.MapControllers();

app.Run();
