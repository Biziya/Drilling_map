using Backend.Repositories;
using Backend.Repositories.ExplorationMap;
using Backend.Repositories.TechnoMap;
using Backend.Repositories.Dashboard;
using Backend.Models.Dashboard;
using Backend.Services;
using Backend.Controllers;
using Dapper;

var builder = WebApplication.CreateBuilder(args);

DefaultTypeMap.MatchNamesWithUnderscores = true;

builder.Services.AddControllers();
builder.Services.AddSwaggerGen();

// Only /api/me challenges the browser. IIS handles Windows authentication in production.
var negotiate = builder.Configuration.GetValue<bool?>("AccountNegotiate")
    ?? (OperatingSystem.IsWindows() && builder.Environment.IsDevelopment());
builder.Services.AddSingleton(new AccountAuthentication(negotiate));
if (negotiate)
    builder.Services.AddAuthentication().AddNegotiate();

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

builder.Services.AddCors(options =>
{
    options.AddPolicy("Account", policy =>
    {
        // Credentialed requests require an explicit frontend origin.
        var origin = builder.Configuration["AccountFrontendOrigin"];
        if (builder.Environment.IsDevelopment()) origin ??= "http://localhost:5173";
        if (!string.IsNullOrWhiteSpace(origin))
            policy.WithOrigins(origin).WithMethods("GET").AllowCredentials();
    });

    options.AddPolicy("ReactFrontend", policy =>
    {
        policy
            .AllowAnyOrigin()
            .AllowAnyHeader()
            .AllowAnyMethod();
    });
});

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
app.UseCors("ReactFrontend");
if (negotiate)
    app.UseAuthentication();

// Liveness probe for the frontend's Online/Offline indicator. Deliberately
// does not touch the database: it answers "is the API up?".
app.MapGet("/api/health", () => Results.Ok());

app.MapControllers();

app.Run();
