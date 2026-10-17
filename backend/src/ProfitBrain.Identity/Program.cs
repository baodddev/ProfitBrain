using System.Security.Cryptography.X509Certificates;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.Identity;
using ProfitBrain.Application;
using ProfitBrain.Application.Abstractions;
using ProfitBrain.Domain.Users;
using ProfitBrain.Identity;
using ProfitBrain.Identity.Claims;
using ProfitBrain.Identity.Endpoints;
using ProfitBrain.Identity.Seed;
using ProfitBrain.Infrastructure;
using ProfitBrain.Infrastructure.Configuration;
using ProfitBrain.Infrastructure.Identity;
using ProfitBrain.Infrastructure.Persistence;
using ProfitBrain.Infrastructure.Tenancy;
using Serilog;
using static OpenIddict.Abstractions.OpenIddictConstants;

DotEnv.LoadForDevelopment(); // secret dev nằm trong backend/.env, không nằm trong appsettings
var builder = WebApplication.CreateBuilder(args);

builder.Host.UseSerilog((context, services, logger) => logger
    .ReadFrom.Configuration(context.Configuration)
    .ReadFrom.Services(services)
    .Enrich.FromLogContext()
    .Enrich.WithProperty("Application", "ProfitBrain.Identity"));

builder.Services
    .AddApplication()
    .AddInfrastructure(builder.Configuration);

// Đăng nhập tìm user theo email trước khi biết tenant → không lọc tenant ở Authorization Server.
builder.Services.AddSingleton<ITenantContext, SystemTenantContext>();
builder.Services.AddSingleton<ICurrentUser, UnavailableCurrentUser>();
builder.Services.AddSingleton<IEventPublisher, UnavailableEventPublisher>();
builder.Services.AddSingleton<IBlobStorage, UnavailableBlobStorage>();
builder.Services.AddSingleton<IAiAgentClient, UnavailableAiAgentClient>();
builder.Services.AddScoped<TokenPrincipalFactory>();

builder.Services.AddIdentity<User, Role>(IdentitySetup.ConfigureOptions)
    .AddEntityFrameworkStores<AppDbContext>()
    .AddDefaultTokenProviders();

builder.Services.ConfigureApplicationCookie(o =>
{
    o.LoginPath = "/Account/Login";
    o.Cookie.Name = "pb.auth";
    o.Cookie.HttpOnly = true;
    o.Cookie.SecurePolicy = CookieSecurePolicy.Always;
    o.Cookie.SameSite = SameSiteMode.Lax;
    o.ExpireTimeSpan = TimeSpan.FromHours(8);
    o.SlidingExpiration = true;
});

builder.Services.Configure<ClientOptions>(builder.Configuration.GetSection(ClientOptions.SectionName));
builder.Services.Configure<DevSeedOptions>(builder.Configuration.GetSection(DevSeedOptions.SectionName));

var issuer = builder.Configuration["Identity:Issuer"]
    ?? throw new InvalidOperationException("Thiếu cấu hình Identity:Issuer.");

builder.Services.AddOpenIddict()
    .AddServer(o =>
    {
        o.SetIssuer(new Uri(issuer));

        o.SetAuthorizationEndpointUris("connect/authorize")
            .SetTokenEndpointUris("connect/token")
            .SetUserInfoEndpointUris("connect/userinfo")
            .SetEndSessionEndpointUris("connect/endsession")
            .SetRevocationEndpointUris("connect/revoke")
            .SetIntrospectionEndpointUris("connect/introspect");

        // OAuth 2.1: không Implicit, không Password grant; PKCE bắt buộc.
        o.AllowAuthorizationCodeFlow()
            .AllowRefreshTokenFlow()
            .AllowClientCredentialsFlow()
            .RequireProofKeyForCodeExchange();
        o.Configure(options => options.CodeChallengeMethods.Remove(CodeChallengeMethods.Plain));

        o.RegisterScopes(Scopes.OpenId, Scopes.Profile, Scopes.Email, Scopes.OfflineAccess, Scopes.Roles,
            ApiScopes.Api, ApiScopes.Analysis, ApiScopes.ApiSystem, ApiScopes.InternalData);

        // Thời hạn token theo mục 10.4. Refresh token xoay vòng là mặc định của OpenIddict.
        o.SetAccessTokenLifetime(TimeSpan.FromMinutes(15))
            .SetIdentityTokenLifetime(TimeSpan.FromMinutes(15))
            .SetAuthorizationCodeLifetime(TimeSpan.FromSeconds(60))
            .SetRefreshTokenLifetime(TimeSpan.FromDays(14))
            // Mặc định OpenIddict cho dùng lại refresh token cũ trong 30 giây. Tắt đi để token cũ bị dùng lại
            // là bị từ chối ngay và OpenIddict thu hồi cả chuỗi token của authorization đó (mục 10.4).
            .SetRefreshTokenReuseLeeway(TimeSpan.Zero);
        o.UseReferenceRefreshTokens();

        // API là Resource Server riêng, verify JWT bằng JWKS → access token ký nhưng không mã hóa.
        o.DisableAccessTokenEncryption();

        if (builder.Environment.IsDevelopment())
        {
            o.AddDevelopmentEncryptionCertificate().AddDevelopmentSigningCertificate();
        }
        else
        {
            o.AddSigningCertificate(LoadCertificate(builder.Configuration, "Identity:SigningCertificate"));
            o.AddEncryptionCertificate(LoadCertificate(builder.Configuration, "Identity:EncryptionCertificate"));
        }

        o.UseAspNetCore()
            .EnableAuthorizationEndpointPassthrough()
            .EnableTokenEndpointPassthrough()
            .EnableUserInfoEndpointPassthrough()
            .EnableEndSessionEndpointPassthrough()
            .EnableStatusCodePagesIntegration();
    });

builder.Services.AddRazorPages();

// SPA gọi /connect/token, /connect/revoke, discovery từ origin khác (PKCE thuần, quyết định #13).
builder.Services.AddCors(o => o.AddDefaultPolicy(policy => policy
    .WithOrigins(builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [])
    .AllowAnyHeader()
    .WithMethods("GET", "POST")));

builder.Services.AddHostedService<StartupSeeder>();

var app = builder.Build();

if (!app.Environment.IsDevelopment())
    app.UseHsts();

app.UseHttpsRedirection();
app.UseSerilogRequestLogging();
app.UseRouting();
app.UseCors();          // phải trước UseAuthentication: OpenIddict xử lý /connect/token ở bước authentication
app.UseAuthentication();
app.UseAuthorization();

app.MapRazorPages();
app.MapConnectEndpoints();
app.MapHealthChecks("/health/live", new HealthCheckOptions { Predicate = _ => false });
app.MapHealthChecks("/health/ready", new HealthCheckOptions { Predicate = c => c.Tags.Contains("ready") });

app.Run();

static X509Certificate2 LoadCertificate(IConfiguration configuration, string section)
{
    var path = configuration[$"{section}:Path"]
        ?? throw new InvalidOperationException($"Thiếu cấu hình {section}:Path.");
    return X509CertificateLoader.LoadPkcs12FromFile(path, configuration[$"{section}:Password"]);
}
