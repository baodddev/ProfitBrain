using ProfitBrain.Application.Analysis;

namespace ProfitBrain.UnitTests.Analysis;

public class QuotaDayTests
{
    [Theory]
    [InlineData("2026-10-17T16:59:00+00:00", "2026-10-17", 60)] // 23:59 giờ VN
    [InlineData("2026-10-17T17:01:00+00:00", "2026-10-18", 86340)] // 00:01 giờ VN
    public void Day_and_reset_follow_vietnam_time(string utc, string day, int seconds)
    {
        var now = DateTimeOffset.Parse(utc, System.Globalization.CultureInfo.InvariantCulture);
        QuotaDay.Of(now).Should().Be(DateOnly.Parse(day, System.Globalization.CultureInfo.InvariantCulture));
        QuotaDay.SecondsUntilNextDay(now).Should().Be(seconds);
    }
}
