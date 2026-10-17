using FluentValidation;
using MediatR;
using Microsoft.Extensions.DependencyInjection;
using ProfitBrain.Application.Common.Behaviors;

namespace ProfitBrain.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        var assembly = typeof(DependencyInjection).Assembly;

        services.AddMediatR(cfg =>
        {
            cfg.RegisterServicesFromAssembly(assembly);
            cfg.AddOpenBehavior(typeof(LoggingBehavior<,>));
            cfg.AddOpenBehavior(typeof(ValidationBehavior<,>));
        });
        services.AddValidatorsFromAssembly(assembly, includeInternalTypes: true);
        services.AddScoped<Analytics.AnalyticsScope>();
        services.AddScoped<Analysis.ChatTurnRelay>();

        return services;
    }
}
