using Backend.Models.Dashboard;
using Backend.Services;
using static Backend.Tests.Fixtures;

namespace Backend.Tests;

/// <summary>
/// Pins today's dashboard maths on a small, hand-checked 2026 data set.
/// The campaign is weeks 14-45 with a 38,000 m target (appsettings.json).
///
/// These are characterization tests. They record what the code does now,
/// so a refactor that moves a number fails here first. A failure is not
/// necessarily a bug in the new code, but it must be explained before the
/// expected value changes. A Power BI rule change must update these tests
/// in the same commit.
/// </summary>
public class DrillingServiceTests
{
    private static readonly string[] None = [];

    // Week 14 starts Monday 30 March 2026, week 15 on 6 April, week 20 on
    // 11 May, week 46 on 9 November; week 13 starts 23 March.
    private static readonly IReadOnlyList<Hole> Holes2026 =
    [
        Hole("H1", "DEVELOP", "VALIDATED", "2026-03-30", core: 50, destructive: 100, rig: "R2", recovery: 90, deviation: 2),
        Hole("H2", "PRODUCT", "VALIDATED", "2026-03-31", destructive: 400, rig: "R1", deviation: 1),
        // A second row for H2: counted once as a hole, its metres added.
        Hole("H2", "PRODUCT", "VALIDATED", "2026-04-01", destructive: 10, rig: "R1"),
        Hole("H3", "INJECT", "REALIZED", "2026-04-07", core: 20, destructive: 380, rig: "R2", recovery: 80, deviation: 3),
        Hole("H4", "PIEZO", "VALIDATED", "2026-04-08", destructive: 200, rig: "R1"),
        Hole("H5", "PRODUCT", "FAILED", "2026-05-11", destructive: 150, rig: "R2"),
        // Week 13: before the campaign. In the weekly bars, not in the totals.
        Hole("H6", "DEVELOP", "VALIDATED", "2026-03-24", core: 30, destructive: 70, rig: "R1", recovery: 70, deviation: 4),
        // No rig, and a status the Hydro rule does not accept.
        Hole("H8", "PIEZO", "INPROGRESS", "2026-04-09", destructive: 50),
        // Week 46: after the campaign. Unknown purpose, so its DrillPurpose names it.
        Hole("H9", "NEWTYPE", "VALIDATED", "2026-11-09", destructive: 30, rig: "R3", drillPurpose: "Geotech"),
    ];

    private static readonly IReadOnlyList<Hole> Holes2024 =
    [
        Hole("OLD", "PRODUCT", "VALIDATED", "2024-06-03", destructive: 300, rig: "R1"),
    ];

    private static readonly DrillingService Service = ServiceWith(new Dictionary<int, IReadOnlyList<Hole>>
    {
        [2026] = Holes2026,
        [2024] = Holes2024,
    });

    // --- Holes drilled card ------------------------------------------------

    [Fact]
    public async Task Summary_counts_distinct_holes_inside_the_campaign()
    {
        var summary = await Service.GetSummaryAsync(2026, None, None, null, null, default);

        // H1, H2 (twice), H3, H4, H5, H8. Not H6 (week 13) or H9 (week 46).
        Assert.Equal(6, summary.HoleCount);
        Assert.Equal(14, summary.StartWeek);
        Assert.Equal(45, summary.EndWeek);
        Assert.Equal(38000m, summary.AnnualTarget);
    }

    [Fact]
    public async Task Summary_follows_category_rig_and_week_filters()
    {
        Assert.Equal(1, (await Service.GetSummaryAsync(2026, ["Techno"], None, null, null, default)).HoleCount);
        // R1 in the campaign: H2 (two rows) and H4. H6 is week 13.
        Assert.Equal(2, (await Service.GetSummaryAsync(2026, None, ["R1"], null, null, default)).HoleCount);
        // Week 15 only: H3, H4, H8.
        Assert.Equal(3, (await Service.GetSummaryAsync(2026, None, None, 15, 15, default)).HoleCount);
    }

    [Fact]
    public async Task Summary_without_a_campaign_counts_the_whole_year()
    {
        var summary = await Service.GetSummaryAsync(2024, None, None, null, null, default);

        Assert.Equal(1, summary.HoleCount);
        Assert.Null(summary.StartWeek);
        Assert.Null(summary.AnnualTarget);
    }

    // --- Weekly chart: Realized, Cumulative, Target, % Cored, averages ------

    [Fact]
    public async Task Weekly_has_every_week_of_the_year()
    {
        var weekly = await Service.GetWeeklyAsync(2026, None, None, default);

        Assert.Equal(53, weekly.Count);
        Assert.Equal(Enumerable.Range(1, 53), weekly.Select(w => w.WeekNum));
        Assert.Equal("S01", weekly[0].WeekLabel);
    }

    [Fact]
    public async Task Weekly_figures_match_the_hand_checked_values()
    {
        var week = (await Service.GetWeeklyAsync(2026, None, None, default)).ToDictionary(w => w.WeekNum);

        // Week 13: drilled, but before the campaign, so the cumulative line stays at 0.
        Assert.Equal(100m, week[13].RealizedM);
        Assert.Equal(0m, week[13].CumulativeM);
        Assert.Null(week[13].CumulativeTargetM);
        Assert.False(week[13].InCampaign);

        // Week 14: H1 150 + H2 400 + H2 10.
        Assert.Equal(3, week[14].HoleCount);
        Assert.Equal(560m, week[14].RealizedM);
        Assert.Equal(560m, week[14].CumulativeM);
        Assert.Equal(1187.5m, week[14].CumulativeTargetM);
        Assert.Equal(50m / 560m, week[14].PctCored);
        Assert.Equal(1.5m, week[14].AvgDeviationPct);  // Mean of 2 and 1; the blank is skipped.
        Assert.Equal(90m, week[14].AvgRecoveryPct);    // Only H1 has a recovery.
        Assert.True(week[14].InCampaign);

        // Week 15: H3 400 + H4 200 + H8 50.
        Assert.Equal(650m, week[15].RealizedM);
        Assert.Equal(1210m, week[15].CumulativeM);
        Assert.Equal(20m / 650m, week[15].PctCored);

        // Week 20: H5 150.
        Assert.Equal(1360m, week[20].CumulativeM);
        Assert.Equal(8312.5m, week[20].CumulativeTargetM);

        // Week 46: drilled after the campaign, so the cumulative stays put.
        Assert.Equal(30m, week[46].RealizedM);
        Assert.Equal(1360m, week[46].CumulativeM);
        Assert.Equal(38000m, week[46].CumulativeTargetM);
        Assert.False(week[46].InCampaign);

        // An empty week has no % cored and no averages, not zero.
        Assert.Equal(0m, week[1].RealizedM);
        Assert.Null(week[1].PctCored);
        Assert.Null(week[1].AvgDeviationPct);
        Assert.Null(week[1].AvgRecoveryPct);
    }

    [Fact]
    public async Task Weekly_by_rig_groups_week_and_rig_and_skips_holes_without_a_rig()
    {
        var rows = await Service.GetWeeklyByRigAsync(2026, None, None, default);

        Assert.Equal(
            new (int, string, decimal)[]
            {
                (13, "R1", 100m), (14, "R1", 410m), (14, "R2", 150m), (15, "R1", 200m),
                (15, "R2", 400m), (20, "R2", 150m), (46, "R3", 30m),
            },
            rows.Select(r => (r.WeekNum, r.Rig, r.RealizedM)));
    }

    // --- Flat reference lines -----------------------------------------------

    [Fact]
    public async Task Campaign_averages_are_ratio_of_sums_over_the_campaign()
    {
        var averages = await Service.GetCampaignAveragesAsync(2026, None, None, null, null, default);

        Assert.Equal(2m, averages.CampaignAvgDeviationPct);   // Mean of 2, 1, 3.
        Assert.Equal(85m, averages.CampaignAvgRecoveryPct);   // Mean of 90, 80.
        Assert.Equal(70m / 1360m, averages.CampaignPctCored); // Cored 50+20 over 1,360 m.
    }

    [Fact]
    public async Task Campaign_averages_are_empty_without_a_campaign()
    {
        var averages = await Service.GetCampaignAveragesAsync(2024, None, None, null, null, default);

        Assert.Null(averages.CampaignAvgDeviationPct);
        Assert.Null(averages.CampaignAvgRecoveryPct);
        Assert.Null(averages.CampaignPctCored);
    }

    // --- Donuts -------------------------------------------------------------

    [Fact]
    public async Task Type_split_groups_campaign_metres_by_category()
    {
        var split = await Service.GetTypeSplitAsync(2026, None, None, null, null, default);

        Assert.Equal(
            new (string, decimal, decimal, int)[]
            {
                ("Delineation", 50m, 100m, 1),
                ("Hybrid", 20m, 380m, 1),
                ("Hydro", 0m, 200m, 1),
                ("Other", 0m, 200m, 2),   // H5 (FAILED) and H8 (INPROGRESS piezometer).
                ("Techno", 0m, 410m, 2),  // H2's two rows.
            },
            split.Select(s => (s.Category, s.CoredM, s.DestructiveM, s.HoleCount)));
    }

    [Fact]
    public async Task Type_split_is_empty_without_a_campaign()
        => Assert.Empty(await Service.GetTypeSplitAsync(2024, None, None, null, null, default));

    // --- Slicers ------------------------------------------------------------

    [Fact]
    public async Task Filters_list_every_category_and_rig_and_the_configured_donuts()
    {
        var filters = await Service.GetFiltersAsync(2026, None, None, default);

        Assert.Equal(["Delineation", "Geotech", "Hybrid", "Hydro", "Other", "Techno"], filters.Categories);
        Assert.Equal(["R1", "R2", "R3"], filters.Rigs);
        Assert.Equal(["Delineation", "Techno", "Hydro", "Hybrid", "Other"], filters.Donuts.Select(d => d.Category));
        Assert.Equal([2026, 2025], filters.Years.Select(y => y.Year));
    }

    [Fact]
    public async Task Each_slicer_narrows_the_other()
    {
        var byRig = await Service.GetFiltersAsync(2026, None, ["R1"], default);
        var byCategory = await Service.GetFiltersAsync(2026, ["Hybrid"], None, default);

        Assert.Equal(["Delineation", "Hydro", "Techno"], byRig.Categories);
        Assert.Equal(["R2"], byCategory.Rigs);
        Assert.Equal(["Hybrid"], byCategory.Donuts.Select(d => d.Category));
    }
}
