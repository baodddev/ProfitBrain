using System.Diagnostics;
using System.Security.Claims;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using ProfitBrain.Api.Authorization;
using ProfitBrain.Api.Endpoints;
using ProfitBrain.Api.Middleware;
using ProfitBrain.Api.OpenApi;
using ProfitBrain.Api.RateLimiting;
using ProfitBrain.Api.Services;
using ProfitBrain.Application;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Infrastructure;
using ProfitBrain.Infrastructure.Agent;
using ProfitBrain.Infrastructure.Configuration;
using ProfitBrain.Infrastructure.Messaging;
using ProfitBrain.Infrastructure.Observability;
using OpenTelemetry.Trace;
using ProfitBrain.Infrastructure.Storage;
using Scalar.AspNetCore;
using Serilog;

DotEnv.LoadForDevelopment(); // secret dev nằm trong backend/.env, không nằm trong appsettings
var builder = WebApplication.CreateBuilder(args);

builder.Host.UseSerilog((context, services, logger) => logger
    .ReadFrom.Configuration(context.Configuration)
    .ReadFrom.Services(services)
    .Enrich.FromLogContext()
    .Enrich.WithProperty("Application", "ProfitBrain.Api"));

builder.Services
    .AddApplication()
    .AddInfrastructure(builder.Configuration)
    .AddBlobStorage(builder.Configuration)
    .AddMessaging(builder.Configuration) // Api chỉ publish qua outbox; consumer chạy ở Worker
    .AddIdentityStores()
    .AddAiAgent(builder.Configuration)
    .AddTelemetry(builder.Configuration, "ProfitBrain.Api", tracing => tracing.AddAspNetCoreInstrumentation(o =>
        o.Filter = http => !http.Request.Path.StartsWithSegments("/health")));

builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<HttpCurrentUser>();
builder.Services.AddScoped<ICurrentUser>(sp => sp.GetRequiredService<HttpCurrentUser>());
builder.Services.AddScoped<ITenantContext>(sp => sp.GetRequiredService<HttpCurrentUser>());

builder.Services
    .AddApiAuthentication(builder.Configuration)
    .AddApiAuthorization();

builder.Services.AddProblemDetails(o => o.CustomizeProblemDetails = ctx =>
    ctx.ProblemDetails.Extensions["traceId"] = Activity.Current?.Id ?? ctx.HttpContext.TraceIdentifier);
builder.Services.AddExceptionHandler<GlobalExceptionHandler>();

builder.Services.ConfigureHttpJsonOptions(o =>
    o.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));

builder.Services.AddCors(o => o.AddDefaultPolicy(policy => policy
    .WithOrigins(builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [])
    .AllowAnyHeader()
    .AllowAnyMethod()
    .WithExposedHeaders(RequestContextLoggingMiddleware.HeaderName, Microsoft.Net.Http.Headers.HeaderNames.RetryAfter)));

builder.Services.AddChatRateLimit(builder.Configuration);

builder.Services.AddOpenApi(o => o.AddDocumentTransformer<BearerSecuritySchemeTransformer>());

var app = builder.Build();

app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseSerilogRequestLogging(o => o.EnrichDiagnosticContext = (diagnostics, http) =>
{
    // Log hoàn tất request nằm ngoài RequestContextLoggingMiddleware nên phải gắn lại ở đây.
    if (http.User.FindFirstValue(ProfitBrainClaims.TenantId) is { } tenantId)
        diagnostics.Set("TenantId", tenantId);
    if (http.User.FindFirstValue("sub") is { } userId)
        diagnostics.Set("UserId", userId);
});

if (app.Environment.IsDevelopment())
{
    // Swagger UI là middleware file tĩnh, không phải endpoint: phải đứng trước UseAuthorization để không dính FallbackPolicy.
    app.UseSwaggerUI(o =>
    {
        o.SwaggerEndpoint("/openapi/v1.json", "ProfitBrain API v1");
        o.RoutePrefix = "swagger";
        o.DocumentTitle = "ProfitBrain API";
        o.EnablePersistAuthorization();
    });
}

app.UseCors();
app.UseAuthentication();
app.UseMiddleware<RequestContextLoggingMiddleware>();
app.UseAuthorization();
app.UseRateLimiter(); // sau xác thực: partition theo user

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi().AllowAnonymous();
    app.MapScalarApiReference().AllowAnonymous();
}

app.MapHealthChecks("/health/live", new HealthCheckOptions { Predicate = _ => false }).AllowAnonymous();
app.MapHealthChecks("/health/ready", new HealthCheckOptions { Predicate = c => c.Tags.Contains("ready") }).AllowAnonymous();

app.MapApiV1();

app.Run();

public partial class Program;
