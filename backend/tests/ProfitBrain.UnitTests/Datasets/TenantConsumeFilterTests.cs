using MassTransit;
using NSubstitute;
using ProfitBrain.Contracts.Datasets;
using ProfitBrain.Infrastructure.Messaging;
using ProfitBrain.Infrastructure.Tenancy;

namespace ProfitBrain.UnitTests.Datasets;

public class TenantConsumeFilterTests
{
    [Fact]
    public void Tenant_is_read_from_message_and_from_faults()
    {
        var tenant = Guid.NewGuid();
        var uploaded = new DatasetUploaded(tenant, Guid.NewGuid(), Guid.NewGuid());
        var fault = Substitute.For<Fault<DatasetUploaded>>();
        fault.Message.Returns(uploaded);

        TenantConsumeFilter<DatasetUploaded>.TenantOf(uploaded).Should().Be(tenant);
        TenantConsumeFilter<Fault<DatasetUploaded>>.TenantOf(fault).Should().Be(tenant);
        TenantConsumeFilter<object>.TenantOf(new object()).Should().BeNull();
    }

    [Fact]
    public void Message_tenant_context_cannot_switch_tenant_within_a_scope()
    {
        var context = new MessageTenantContext();
        var tenant = Guid.NewGuid();
        context.Set(tenant);
        context.Set(tenant);

        var act = () => context.Set(Guid.NewGuid());

        act.Should().Throw<InvalidOperationException>();
        context.TenantId.Should().Be(tenant);
    }
}
