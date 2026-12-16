using Backend.Controllers;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Negotiate;
using Microsoft.Data.SqlClient;

namespace Backend.Access;

[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
public sealed class RequirePermissionAttribute(string name) : Attribute
{
    public string Name { get; } = name;
}

// Run before every controller, including the legacy account endpoint.
// Health is the only endpoint with anonymous metadata.
public sealed class AccessGate(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext context, IAccessStore store, AccountAuthentication auth)
    {
        if (context.GetEndpoint()?.Metadata.GetMetadata<Microsoft.AspNetCore.Authorization.IAllowAnonymous>() != null)
        {
            await next(context);
            return;
        }
        context.Response.Headers.CacheControl = "no-store";
        var required = context.GetEndpoint()?.Metadata.GetMetadata<RequirePermissionAttribute>();
        if (auth.Open && required?.Name == "data.read")
        {
            await next(context);
            return;
        }
        var identity = WindowsAccount.Read(context.User);
        if (identity is null)
        {
            if (auth.Negotiate && context.User.Identity?.IsAuthenticated != true)
                await context.ChallengeAsync(NegotiateDefaults.AuthenticationScheme);
            try { await store.Audit("Authentication", "Missing identity"); }
            catch (Exception) { System.Diagnostics.Trace.TraceWarning("Windows identity unavailable"); }
            await Error(context, 401, "Windows authentication required");
            return;
        }

        store.Identity = identity;
        try
        {
            var user = await store.Lookup();
            if (user != null) store.User = user;
            if (required == null || user?.Can(required.Name) != true)
            {
                await store.Audit("Access", "Denied");
                await Error(context, 403, "Access denied");
                return;
            }
            // Optional consistency check only. A client cannot grant access with this header.
            if (context.Request.Headers.TryGetValue("X-Access-User", out var expected) &&
                expected.ToString() != user.Id.ToString(System.Globalization.CultureInfo.InvariantCulture))
            {
                await store.Audit("Account changed", "Revalidation required");
                await Error(context, 409, "Account changed");
                return;
            }
        }
        catch (Exception error)
        {
            await Failure(context, error);
            return;
        }
        await next(context);
    }

    public static Task Failure(HttpContext context, Exception error) =>
        error is SqlException or AccessUnavailableException or TimeoutException
            ? Error(context, 503, "Access service unavailable")
            : Error(context, 500, "Unable to verify account");

    static Task Error(HttpContext context, int code, string title)
    {
        context.Response.StatusCode = code;
        return context.Response.WriteAsJsonAsync(new { status = code, title });
    }
}
