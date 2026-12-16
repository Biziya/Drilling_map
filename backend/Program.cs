using Backend.Repositories;
using Backend.Repositories.ExplorationMap;
using Backend.Repositories.TechnoMap;
using Backend.Repositories.Dashboard;
using Backend.Models.Dashboard;
using Backend.Services;
using Backend.Controllers;
using Dapper;
using Backend.Access;

var builder = WebApplication.CreateBuilder(args);

DefaultTypeMap.MatchNamesWithUnderscores = true;

builder.Services.AddControllers();
builder.Services.AddSwaggerGen();

var access = AccountAuthentication.From(builder.Configuration, builder.Environment.IsDevelopment());
builder.Services.AddSingleton(access);
if (access.Negotiate)
    builder.Services.AddAuthentication(Microsoft.AspNetCore.Authentication.Negotiate.NegotiateDefaults.AuthenticationScheme).AddNegotiate();
else
    builder.Services.AddAuthentication();
builder.Services.AddAuthorization();
builder.Services.AddScoped<IAccessStore, AccessStore>();

// Singleton: it only holds the connection string.
builder.Services.AddSingleton<SqlConnectionFactory>();
builder.Services.AddScoped<ExplorationMapRepository>();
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
// Singleton: it holds the per-query load locks that every request shares.
builder.Services.AddSingleton<QueryCache>();
builder.Services.AddScoped<HoleRepository>();
builder.Services.AddScoped<DrillingService>();

builder.Services.AddHttpContextAccessor();
builder.Services.AddCors();
builder.Services.AddOptions<Microsoft.AspNetCore.Cors.Infrastructure.CorsOptions>()
    .Configure<IHttpContextAccessor>((options, requests) =>
{
    options.AddPolicy("Account", policy =>
    {
        // Credentialed requests require an explicit frontend origin.
        var origin = builder.Configuration["AccountFrontendOrigin"];
        if (builder.Environment.IsDevelopment()) origin ??= "http://localhost:5173";
        if (!string.IsNullOrWhiteSpace(origin))
            policy.WithOrigins(origin);
        else if (access.Open)
        {
            // Internal IIS frontend on the API host's standard web port.
            policy.SetIsOriginAllowed(value => Uri.TryCreate(value, UriKind.Absolute, out var site)
                && site.Scheme is "http" or "https" && site.IsDefaultPort
                && string.Equals(site.Host, requests.HttpContext?.Request.Host.Host, StringComparison.OrdinalIgnoreCase));
        }
        policy.WithMethods("GET", "POST").WithHeaders("X-Drilling-Action", "X-Access-User").AllowCredentials();
    });

    // Open mode: data requests carry no credentials, so any internal page may
    // read them, as before access control existed. Only the account endpoints
    // (/api/me, /api/auth) use the credentialed Account policy.
    options.AddPolicy("ReactFrontend", policy =>
    {
        policy
            .AllowAnyOrigin()
            .AllowAnyHeader()
            .AllowAnyMethod();
    });
});

// Fail at startup rather than block every request later.
access.RequireFrontendOrigin(builder.Configuration, builder.Environment.IsDevelopment());

var app = builder.Build();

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
if (!app.Environment.IsDevelopment() && !access.Open)
{
    app.UseHsts();
    app.Use(async (context, next) =>
    {
        if (!context.Request.IsHttps) { context.Response.StatusCode = 400; return; }
        await next();
    });
}
app.UseRouting();
app.UseCors(access.DefaultCorsPolicy);
app.UseAuthentication();
// The gate handles its own access-store failures. Anything a controller throws
// keeps ASP.NET Core's default handling, so it is logged in full.
app.UseMiddleware<AccessGate>();
app.UseAuthorization();

// Liveness probe for the frontend's Online/Offline indicator. Deliberately
// does not touch the database: it answers "is the API up?".
app.MapGet("/api/health", () => Results.Ok()).AllowAnonymous();

app.MapControllers();

app.Run();
