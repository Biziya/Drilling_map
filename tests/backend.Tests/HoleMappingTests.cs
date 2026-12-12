using System.Data;
using Backend.Models.Dashboard;
using Dapper;

namespace Backend.Tests;

/// <summary>
/// Row -> Hole mapping as HoleRepository's query returns it, through Dapper's
/// own mapper, with no database: the column names are the query's aliases.
/// Guards the read-only (init) properties and the NULL handling the dashboard
/// maths depends on.
/// </summary>
public class HoleMappingTests
{
    private static DataTable Rows()
    {
        var table = new DataTable();
        table.Columns.Add("HoleId", typeof(string));
        table.Columns.Add("RigNumber", typeof(string));
        table.Columns.Add("DrillPurpose", typeof(string));
        table.Columns.Add("HolePurpose", typeof(string));
        table.Columns.Add("HoleStatus", typeof(string));
        table.Columns.Add("CoreLengthM", typeof(decimal));
        table.Columns.Add("DestructiveLengthM", typeof(decimal));
        table.Columns.Add("TotalRecoveryPct", typeof(decimal));
        table.Columns.Add("DeviationMaxPct", typeof(decimal));
        table.Columns.Add("StartingDate", typeof(DateTime));

        table.Rows.Add("ZOO-001", "R1", "Delineation", "DEVELOP", "VALIDATED", 50.5m, 100m, 92.3m, 1.2m, new DateTime(2026, 3, 30, 8, 0, 0));
        table.Rows.Add("ZOO-002", DBNull.Value, DBNull.Value, "PRODUCT", "REALIZED", DBNull.Value, 400m, DBNull.Value, DBNull.Value, new DateTime(2026, 4, 7));

        return table;
    }

    private static List<Hole> Map()
    {
        using var reader = Rows().CreateDataReader();

        return reader.Parse<Hole>().ToList();
    }

    [Fact]
    public void Maps_every_column_into_the_read_only_properties()
    {
        var hole = Map()[0];

        Assert.Equal("ZOO-001", hole.HoleId);
        Assert.Equal("R1", hole.RigNumber);
        Assert.Equal("Delineation", hole.DrillPurpose);
        Assert.Equal("DEVELOP", hole.HolePurpose);
        Assert.Equal("VALIDATED", hole.HoleStatus);
        Assert.Equal(50.5m, hole.CoreLengthM);
        Assert.Equal(100m, hole.DestructiveLengthM);
        Assert.Equal(92.3m, hole.TotalRecoveryPct);
        Assert.Equal(1.2m, hole.DeviationMaxPct);
        Assert.Equal(new DateTime(2026, 3, 30, 8, 0, 0), hole.StartingDate);
        Assert.Equal(14, hole.StartWeek);
    }

    [Fact]
    public void Keeps_NULLs_as_null_and_counts_them_as_zero_metres()
    {
        var hole = Map()[1];

        Assert.Null(hole.RigNumber);
        Assert.Null(hole.CoreLengthM);
        Assert.Null(hole.TotalRecoveryPct);
        Assert.False(hole.HasCore);
        Assert.Equal(0m, hole.Cored);
        Assert.Equal(400m, hole.TotalM);
    }
}
