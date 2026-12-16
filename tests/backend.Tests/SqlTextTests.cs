using Backend.Repositories;

namespace Backend.Tests;

/// <summary>The map queries are embedded .sql files; a missing EmbeddedResource fails here, not in production.</summary>
public class SqlTextTests
{
    [Theory]
    [InlineData("ExplorationMap.sql", "Exploration Map - drillholes of one year (@Year)")]
    [InlineData("TechnoMap.sql", "Techno Map")]
    public void Loads_each_embedded_query(string file, string header)
    {
        var sql = SqlText.Load(file);

        Assert.StartsWith("/*====", sql);
        Assert.Contains(header, sql);
        Assert.Contains("SELECT", sql);
    }

    [Fact]
    public void Exploration_query_takes_its_year_from_the_parameter()
    {
        var sql = SqlText.Load("ExplorationMap.sql");

        Assert.Contains("@Year AS [Year]", sql);
        Assert.Contains("DATEFROMPARTS(@Year, 1, 1)", sql);
        // No date literal or year constant left in the query itself.
        Assert.DoesNotMatch(@"'20\d{6}'|\b20\d\d AS \[Year\]", sql);
    }

    [Fact]
    public void Names_a_missing_file()
        => Assert.Contains("Missing.sql", Assert.Throws<InvalidOperationException>(() => SqlText.Load("Missing.sql")).Message);
}
