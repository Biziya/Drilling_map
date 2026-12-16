using Backend.Models.ExplorationMap;
using Microsoft.Extensions.Configuration;

public class ExplorationMapOptionsTests
{
    [Fact]
    public void ProductionSettingsKeepShowing2026()
    {
        var options = new ConfigurationBuilder()
            .AddJsonFile("appsettings.json")
            .Build()
            .GetSection(ExplorationMapOptions.Section)
            .Get<ExplorationMapOptions>();

        Assert.Equal(2026, options?.Year);
    }
}
