using ProfitBrain.Infrastructure;
using ProfitBrain.Infrastructure.Configuration;
using ProfitBrain.Infrastructure.Datasets;
using ProfitBrain.Infrastructure.Storage;
using Serilog;

DotEnv.LoadForDevelopment(); // secret dev nằm trong backend/.env, không nằm trong appsettings
var builder = Host.CreateApplicationBuilder(args);

builder.Services.AddSerilog((services, logger) => logger
    .ReadFrom.Configuration(builder.Configuration)
    .ReadFrom.Services(services)
    .Enrich.FromLogContext()
    .Enrich.WithProperty("Application", "ProfitBrain.Worker"));

// Mỗi message mang TenantId; consumer chạy trong scope có tenant đó (query filter + RLS).
builder.Services
    .AddInfrastructure(builder.Configuration)
    .AddBlobStorage(builder.Configuration)
    .AddDatasetWorker(builder.Configuration);

var host = builder.Build();
host.Run();
