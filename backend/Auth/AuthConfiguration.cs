namespace Backend.Auth;

/// <summary>
/// The website-access settings. See README.md in this folder.
/// </summary>
public static class AuthConfiguration
{
    // Only members of at least one of these groups may use the website; an
    // empty list turns the check off. A domain group is written "BDOM\Group";
    // a local group on the server the API runs on is written ".\Group".
    public const string AllowedGroupsKey = "Auth:AllowedGroups";

    // The site's exact origin (scheme, host and port, no path), e.g.
    // http://localhost:5173. Browsers send Windows credentials to another
    // origin's API only when the API names the site's origin.
    public const string FrontendOriginKey = "AccountFrontendOrigin";

    /// <summary>
    /// The AD groups allowed into the website, trimmed and without blanks or
    /// duplicates. ".\Group" becomes "{this computer's name}\Group". Empty
    /// when the check is off.
    /// </summary>
    public static IReadOnlyList<string> GetAllowedGroups(this IConfiguration configuration) =>
        configuration.GetSection(AllowedGroupsKey)
            .GetChildren()
            .Select(child => child.Value?.Trim())
            .Where(group => !string.IsNullOrEmpty(group))
            .Select(group => ToMachineGroup(group!))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToArray();

    // A local group is named after its computer ("WEBSRV01\Bek-Test-Group");
    // ".\" lets the same setting work on any server.
    private static string ToMachineGroup(string group) =>
        group.StartsWith(@".\", StringComparison.Ordinal)
            ? $@"{Environment.MachineName}\{group[2..]}"
            : group;
}
