using ProfitBrain.Domain.Analysis;

namespace ProfitBrain.UnitTests.Analysis;

public class AnalysisMessageTests
{
    private static readonly DateTimeOffset Now = new(2026, 10, 17, 8, 0, 0, TimeSpan.Zero);

    private static AnalysisMessage Pending() => AnalysisMessage.AssistantPending(Guid.NewGuid(), Guid.NewGuid(), Now);

    [Fact]
    public void Complete_sets_fields_and_completed_at()
    {
        var m = Pending();
        m.Status.Should().Be(AnalysisMessageStatus.Streaming);
        m.CreatedAt.Should().BeAfter(Now, "câu trả lời xếp sau câu hỏi tạo cùng lúc");

        m.Complete("Theo dữ liệu", """{"charts":[],"sql":[]}""", 100, 20, 1234, Now.AddSeconds(5));

        m.Status.Should().Be(AnalysisMessageStatus.Completed);
        m.Content.Should().Be("Theo dữ liệu");
        m.Artifacts.Should().Be("""{"charts":[],"sql":[]}""");
        m.TokenInput.Should().Be(100);
        m.TokenOutput.Should().Be(20);
        m.LatencyMs.Should().Be(1234);
        m.CompletedAt.Should().Be(Now.AddSeconds(5));
    }

    [Fact]
    public void Finishing_twice_throws()
    {
        var m = Pending();
        m.Complete("a", "{}", 0, 0, 0, Now);

        m.Invoking(x => x.Fail("LLM_ERROR", Now)).Should().Throw<InvalidOperationException>();
        m.Invoking(x => x.Cancel(Now)).Should().Throw<InvalidOperationException>();
    }

    [Fact]
    public void Feedback_only_on_completed_assistant()
    {
        AnalysisMessage.User(Guid.NewGuid(), Guid.NewGuid(), "hỏi", Now)
            .Invoking(x => x.SetFeedback(1)).Should().Throw<InvalidOperationException>();
        Pending().Invoking(x => x.SetFeedback(1)).Should().Throw<InvalidOperationException>();

        var m = Pending();
        m.Complete("a", "{}", 0, 0, 0, Now);
        m.Invoking(x => x.SetFeedback(2)).Should().Throw<InvalidOperationException>();

        m.SetFeedback(1);
        m.Feedback.Should().Be((short)1);
    }
}
