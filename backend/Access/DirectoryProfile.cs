using System.DirectoryServices.Protocols;
using System.Security.Principal;

namespace Backend.Access;

public sealed record DirectoryProfile(string? FullName, string? DisplayName, string? Department,
    string? Email, string? JobTitle, string? EmployeeId, bool Disabled)
{
    public static DirectoryProfile? Find(IConfiguration settings, string sid)
    {
        var host = settings["Authentication:LdapHost"];
        var root = settings["Authentication:LdapBase"];
        if (!OperatingSystem.IsWindows() || string.IsNullOrWhiteSpace(host) || string.IsNullOrWhiteSpace(root))
            return null;
        try
        {
            var id = new SecurityIdentifier(sid);
            var bytes = new byte[id.BinaryLength];
            id.GetBinaryForm(bytes, 0);
            var filter = string.Concat(bytes.Select(b => $"\\{b:X2}"));
            using var ldap = new LdapConnection(new LdapDirectoryIdentifier(host, 636))
            {
                AuthType = AuthType.Negotiate, Timeout = TimeSpan.FromSeconds(4)
            };
            ldap.SessionOptions.ProtocolVersion = 3;
            ldap.SessionOptions.SecureSocketLayer = true;
            ldap.SessionOptions.ReferralChasing = ReferralChasingOptions.None;
            var request = new SearchRequest(root, $"(&(objectClass=user)(objectSid={filter}))",
                SearchScope.Subtree, "cn", "displayName", "department", "mail", "title", "employeeID", "userAccountControl");
            var result = (SearchResponse)ldap.SendRequest(request);
            if (result.Entries.Count != 1) return null;
            var attributes = result.Entries[0].Attributes;
            string? Read(string name) => attributes[name]?[0] as string;
            if (!int.TryParse(Read("userAccountControl"), out var flags)) return null;
            return new(Read("cn"), Read("displayName"), Read("department"), Read("mail"),
                Read("title"), Read("employeeID"), (flags & 2) != 0);
        }
        catch (Exception ex) when (ex is LdapException or DirectoryOperationException or ArgumentException)
        {
            return null;
        }
    }
}
