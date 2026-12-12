using System.Reflection;

namespace Backend.Repositories;

/// <summary>
/// Reads a query kept as a .sql file next to its repository and compiled into
/// the assembly (EmbeddedResource in backend.csproj). Long queries live in
/// .sql files so they can be opened, run and diffed in SSMS as they are.
/// </summary>
public static class SqlText
{
    /// <summary>The text of the embedded .sql file whose name ends with <paramref name="fileName"/>.</summary>
    public static string Load(string fileName)
    {
        var assembly = typeof(SqlText).Assembly;
        var name = assembly.GetManifestResourceNames().SingleOrDefault(n => n.EndsWith("." + fileName, StringComparison.Ordinal))
            ?? throw new InvalidOperationException($"Embedded SQL '{fileName}' was not found; check the EmbeddedResource in backend.csproj.");

        using var stream = assembly.GetManifestResourceStream(name)!;
        using var reader = new StreamReader(stream);

        return reader.ReadToEnd();
    }
}
