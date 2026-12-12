using Backend.Models.Dashboard;
using Backend.Models.TechnoMap;
using Backend.Services;
using static Backend.Tests.Fixtures;

namespace Backend.Tests;

/// <summary>Week numbering: the DAX WEEKNUM(date, 2), not ISO 8601.</summary>
public class CampaignWeekTests
{
    [Theory]
    [InlineData("2026-01-01", 1)] // Thursday: week 1 holds 1 January.
    [InlineData("2026-01-04", 1)] // Sunday closes week 1.
    [InlineData("2026-01-05", 2)] // Monday opens week 2.
    [InlineData("2026-03-29", 13)]
    [InlineData("2026-03-30", 14)] // 2026 campaign opens.
    [InlineData("2026-11-08", 45)] // 2026 campaign closes.
    [InlineData("2026-11-09", 46)]
    [InlineData("2025-12-31", 53)] // Belongs to 2025, not week 1 of 2026.
    public void Of_matches_WEEKNUM_type_2(string date, int week)
        => Assert.Equal(week, CampaignWeek.Of(DateOnly.Parse(date)));

    [Fact]
    public void A_year_can_have_53_weeks()
    {
        Assert.Equal(53, CampaignWeek.WeeksInYear(2026));
        Assert.Equal(53, CampaignWeek.WeeksInYear(2025));
    }

    [Theory]
    [InlineData(1, "S01")]
    [InlineData(14, "S14")]
    [InlineData(53, "S53")]
    public void Label_is_zero_padded(int week, string label)
        => Assert.Equal(label, CampaignWeek.Label(week));

    [Fact]
    public void Month_of_a_week_is_clamped_to_the_year()
    {
        // Week 1 of 2026 starts on Monday 29 December 2025.
        Assert.Equal(1, CampaignWeek.MonthOfWeek(2026, 1).Number);
        // Week 53 starts on Monday 28 December 2026.
        Assert.Equal(12, CampaignWeek.MonthOfWeek(2026, 53).Number);
        // Week 14 starts on Monday 30 March.
        Assert.Equal(3, CampaignWeek.MonthOfWeek(2026, 14).Number);
    }

    [Fact]
    public void Year_range_is_the_calendar_year_half_open()
        => Assert.Equal(
            (new DateOnly(2026, 1, 1), new DateOnly(2027, 1, 1)),
            CampaignWeek.YearRange(2026));
}

/// <summary>The Cumulative Target (m) measure, using the 2026 targets in appsettings.json.</summary>
public class CampaignTargetTests
{
    private static readonly CampaignTarget Target2026 = Campaigns.Targets.Single(t => t.Year == 2026);

    [Fact]
    public void Config_holds_the_2026_campaign()
    {
        Assert.Equal(14, Target2026.StartWeek);
        Assert.Equal(45, Target2026.EndWeek);
        Assert.Equal(38000m, Target2026.AnnualTarget);
        Assert.Equal(32, Target2026.WeekCount);
    }

    [Theory]
    [InlineData(13, null)]        // Before the campaign opens.
    [InlineData(14, "1187.5")]    // 1/32 of 38,000.
    [InlineData(20, "8312.5")]    // 7/32.
    [InlineData(45, "38000")]     // Full target in the last week.
    [InlineData(46, "38000")]     // Flat afterwards.
    public void Ramps_linearly_inside_the_campaign(int week, string? expected)
        => Assert.Equal(expected is null ? null : decimal.Parse(expected), Target2026.CumulativeTarget(week));

    [Theory]
    [InlineData(13, false)]
    [InlineData(14, true)]
    [InlineData(45, true)]
    [InlineData(46, false)]
    public void Contains_the_campaign_weeks_inclusive(int week, bool inside)
        => Assert.Equal(inside, Target2026.Contains(week));
}

/// <summary>The "Drilling Detail Category" SWITCH(TRUE()), via the rules in appsettings.json.</summary>
public class CategoryTests
{
    private static readonly Backend.Services.DrillingService Service = ServiceWith(new Dictionary<int, IReadOnlyList<Hole>>());

    [Theory]
    [InlineData("DEVELOP", "VALIDATED", null, "Delineation")]
    [InlineData("SEDIMENT", "INPROGRESS", null, "Delineation")]
    [InlineData("SER", "REALIZED", null, "Ra-Grade")]
    [InlineData("PRODUCT", "VALIDATED", "12.5", "Hybrid")]   // Cored production well.
    [InlineData("INJECT", "REALIZED", "0", "Hybrid")]        // A stored zero counts as cored, as in DAX.
    [InlineData("PRODUCT", "VALIDATED", null, "Techno")]     // Not cored.
    [InlineData("PIEZO", "VALIDATED", null, "Hydro")]
    [InlineData("WATER_WELL", "REALIZED", null, "Hydro")]
    [InlineData("PIEZO", "INPROGRESS", null, "Other")]       // Hydro rule leaves out INPROGRESS.
    [InlineData("PRODUCT", "FAILED", null, "Other")]         // Known purpose, no rule accepts FAILED.
    [InlineData("product", "validated", null, "Techno")]     // Case-insensitive, like DAX IN.
    public void Follows_the_DAX_rules_in_order(string purpose, string status, string? core, string category)
    {
        var hole = Hole("H", purpose, status, "2026-04-01", core: core is null ? null : decimal.Parse(core));

        Assert.Equal(category, Service.CategoryOf(hole));
    }

    [Fact]
    public void An_unknown_purpose_shows_under_its_drill_purpose()
        => Assert.Equal("Geotech", Service.CategoryOf(Hole("H", "NEWTYPE", "VALIDATED", "2026-04-01", drillPurpose: "Geotech")));

    [Fact]
    public void An_unknown_purpose_without_drill_purpose_shows_under_its_hole_purpose()
        => Assert.Equal("NEWTYPE", Service.CategoryOf(Hole("H", "NEWTYPE", "VALIDATED", "2026-04-01")));
}

public class HoleTests
{
    [Fact]
    public void Blank_metres_count_as_zero_like_DAX()
    {
        var hole = Hole("H", "PRODUCT", "VALIDATED", "2026-04-01", core: null, destructive: 400);

        Assert.Equal(0m, hole.Cored);
        Assert.False(hole.HasCore);
        Assert.Equal(400m, hole.TotalM);
    }

    [Fact]
    public void A_hole_belongs_to_the_week_it_started()
        => Assert.Equal(14, Hole("H", "PRODUCT", "VALIDATED", "2026-03-30T23:00:00").StartWeek);
}

public class TechnoMapCategoryTests
{
    [Theory]
    [InlineData("PRODUCT", null, null, "producer")]
    [InlineData(" inject ", null, null, "injector")]
    [InlineData("EAU", null, null, "water")]
    [InlineData("WATER_WELL", null, null, "water")]
    [InlineData("EXPLO", true, null, "ra-grade-sampling")]     // Sampling flags win over Type.
    [InlineData("EXPLO", false, true, "sediment-sampling")]
    [InlineData("SER", null, null, null)]                      // No filter shows it.
    [InlineData(null, null, null, null)]
    public void Resolves_the_frontend_filter_id(string? type, bool? raGrade, bool? sediment, string? expected)
        => Assert.Equal(expected, TechnoMapCategory.Resolve(type, raGrade, sediment));
}

public class SourceTableOptionsTests
{
    [Fact]
    public void Brackets_a_plain_schema_and_name()
        => Assert.Equal("[dbo].[DRILLING_PROGRESS]", new SourceTableOptions().QualifiedName);

    [Fact]
    public void Leaves_out_an_empty_schema()
        => Assert.Equal("[DRILLING_PROGRESS]", new SourceTableOptions { Schema = "" }.QualifiedName);

    [Theory]
    [InlineData("x;drop")]
    [InlineData("a]b")]
    [InlineData("1table")]
    public void Rejects_anything_but_a_plain_identifier(string name)
        => Assert.Throws<InvalidOperationException>(() => new SourceTableOptions { Name = name }.QualifiedName);
}
