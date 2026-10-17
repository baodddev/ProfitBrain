using System.Net;
using System.Text;
using Microsoft.Extensions.DependencyInjection;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.IntegrationTests.Support;

namespace ProfitBrain.IntegrationTests;

public class InfrastructureTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [DockerFact]
    public async Task Readiness_includes_postgres_rabbitmq_storage_and_agent()
    {
        var client = factory.CreateClient();

        // Bus MassTransit khởi động bất đồng bộ → chờ tối đa 30 giây.
        HttpResponseMessage response = null!;
        for (var i = 0; i < 60; i++)
        {
            response = await client.GetAsync("/health/ready");
            if (response.StatusCode == HttpStatusCode.OK)
                break;
            await Task.Delay(500);
        }

        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        var checks = factory.Services.GetRequiredService<Microsoft.Extensions.Options.IOptions<
            Microsoft.Extensions.Diagnostics.HealthChecks.HealthCheckServiceOptions>>().Value.Registrations;
        checks.Where(c => c.Tags.Contains("ready")).Select(c => c.Name)
            .Should().Contain(["postgres", "rabbitmq", "storage", "agent"]);
    }

    [DockerFact]
    public async Task Blob_storage_round_trip_and_prefix_delete()
    {
        var blobs = factory.Services.GetRequiredService<IBlobStorage>();
        var prefix = $"tests/{Guid.NewGuid()}/";
        await blobs.UploadAsync(prefix + "a.csv", new MemoryStream(Encoding.UTF8.GetBytes("xin chào")), "text/csv");
        await blobs.UploadAsync(prefix + "b.csv", new MemoryStream("b"u8.ToArray()), "text/csv");

        await using (var stream = await blobs.OpenReadAsync(prefix + "a.csv"))
            (await new StreamReader(stream, Encoding.UTF8).ReadToEndAsync()).Should().Be("xin chào");

        await blobs.DeletePrefixAsync(prefix);

        var act = () => blobs.OpenReadAsync(prefix + "b.csv");
        await act.Should().ThrowAsync<Amazon.S3.AmazonS3Exception>();
    }
}
