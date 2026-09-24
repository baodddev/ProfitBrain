using System.Reflection;
using MediatR;
using NetArchTest.Rules;

namespace ProfitBrain.ArchitectureTests;

/// <summary>Quy tắc phụ thuộc Clean Architecture (mục 4): Api → Application → Domain; Infrastructure → Application.</summary>
public class LayerDependencyTests
{
    private static readonly Assembly Domain = typeof(ProfitBrain.Domain.Users.User).Assembly;
    private static readonly Assembly Application = typeof(ProfitBrain.Application.DependencyInjection).Assembly;
    private static readonly Assembly Infrastructure = typeof(ProfitBrain.Infrastructure.DependencyInjection).Assembly;
    private static readonly Assembly Api = typeof(ProfitBrain.Api.Authorization.Policies).Assembly;
    private static readonly Assembly Identity = typeof(ProfitBrain.Identity.Claims.TokenPrincipalFactory).Assembly;

    [Fact]
    public void Domain_depends_on_no_other_layer_or_framework()
    {
        var result = Types.InAssembly(Domain).ShouldNot().HaveDependencyOnAny(
                "ProfitBrain.Application", "ProfitBrain.Infrastructure", "ProfitBrain.Api", "ProfitBrain.Identity",
                "ProfitBrain.Worker", "ProfitBrain.Contracts",
                "Microsoft.EntityFrameworkCore", "Microsoft.AspNetCore.Http", "Microsoft.AspNetCore.Mvc",
                "OpenIddict", "MediatR")
            .GetResult();

        result.IsSuccessful.Should().BeTrue(Describe(result));
    }

    [Fact]
    public void Application_does_not_depend_on_outer_layers()
    {
        var result = Types.InAssembly(Application).ShouldNot().HaveDependencyOnAny(
                "ProfitBrain.Infrastructure", "ProfitBrain.Api", "ProfitBrain.Identity", "ProfitBrain.Worker",
                "Microsoft.AspNetCore.Http", "Microsoft.AspNetCore.Mvc", "OpenIddict", "Npgsql", "StackExchange.Redis",
                "MassTransit", "Amazon", "CsvHelper", "ExcelDataReader")
            .GetResult();

        result.IsSuccessful.Should().BeTrue(Describe(result));
    }

    [Fact]
    public void Contracts_depend_only_on_the_base_library()
    {
        var result = Types.InAssembly(typeof(ProfitBrain.Contracts.ITenantMessage).Assembly).ShouldNot().HaveDependencyOnAny(
                "ProfitBrain.Domain", "ProfitBrain.Application", "ProfitBrain.Infrastructure", "MassTransit",
                "Microsoft.EntityFrameworkCore")
            .GetResult();

        result.IsSuccessful.Should().BeTrue(Describe(result));
    }

    [Fact]
    public void Infrastructure_does_not_depend_on_hosts()
    {
        var result = Types.InAssembly(Infrastructure).ShouldNot().HaveDependencyOnAny(
                "ProfitBrain.Api", "ProfitBrain.Identity", "ProfitBrain.Worker")
            .GetResult();

        result.IsSuccessful.Should().BeTrue(Describe(result));
    }

    [Fact]
    public void Api_and_authorization_server_are_independent()
    {
        Types.InAssembly(Api).ShouldNot().HaveDependencyOn("ProfitBrain.Identity").GetResult()
            .IsSuccessful.Should().BeTrue();
        Types.InAssembly(Identity).ShouldNot().HaveDependencyOn("ProfitBrain.Api").GetResult()
            .IsSuccessful.Should().BeTrue();
    }

    [Fact]
    public void Request_handlers_are_internal_implementation_details()
    {
        var result = Types.InAssembly(Application)
            .That().ImplementInterface(typeof(IRequestHandler<,>))
            .Or().ImplementInterface(typeof(IRequestHandler<>))
            .Should().NotBePublic()
            .And().BeSealed()
            .GetResult();

        result.IsSuccessful.Should().BeTrue(Describe(result));
    }

    private static string Describe(TestResult result) =>
        "các type vi phạm: " + string.Join(", ", result.FailingTypeNames ?? []);
}
