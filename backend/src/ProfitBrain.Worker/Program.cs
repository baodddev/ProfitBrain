using ProfitBrain.Application.Abstractions;
using ProfitBrain.Infrastructure;
using ProfitBrain.Infrastructure.Configuration;
using ProfitBrain.Infrastructure.Tenancy;
using Serilog;

// Khung Worker: consumer MassTransit / job Hangfire sẽ được thêm từ Sprint 2 (import dataset).
DotEnv.LoadForDevelopment(); // secret dev nằm trong backend/.env, không nằm trong appsettings
var builder = Host.CreateApplicationBuilder(args);

builder.Services.AddSerilog((services, logger) => logger
    .ReadFrom.Configuration(builder.Configuration)
    .ReadFrom.Services(services)
    .Enrich.FromLogContext()
    .Enrich.WithProperty("Application", "ProfitBrain.Worker"));

builder.Services.AddInfrastructure(builder.Configuration);

// Job nền xử lý dữ liệu của nhiều tenant; mỗi job phải tự lọc theo tenant_id trong message.
builder.Services.AddSingleton<ITenantContext, SystemTenantContext>();

var host = builder.Build();
host.Run();
