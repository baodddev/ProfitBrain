using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi.Models;

namespace ProfitBrain.Api.OpenApi;

/// <summary>
/// Khai báo scheme Bearer (access token do Identity server cấp) để Swagger UI/Scalar gửi kèm header Authorization.
/// </summary>
internal sealed class BearerSecuritySchemeTransformer : IOpenApiDocumentTransformer
{
    public const string SchemeId = "Bearer";

    public Task TransformAsync(OpenApiDocument document, OpenApiDocumentTransformerContext context, CancellationToken cancellationToken)
    {
        document.Components ??= new OpenApiComponents();
        document.Components.SecuritySchemes[SchemeId] = new OpenApiSecurityScheme
        {
            Type = SecuritySchemeType.Http,
            Scheme = "bearer",
            BearerFormat = "JWT",
            In = ParameterLocation.Header,
            Description = "Dán access token (không cần tiền tố \"Bearer \").",
        };

        // Mọi endpoint trong tài liệu đều yêu cầu đăng nhập (FallbackPolicy), nên áp requirement ở cấp tài liệu.
        document.SecurityRequirements.Add(new OpenApiSecurityRequirement
        {
            [new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = SchemeId },
            }] = [],
        });

        return Task.CompletedTask;
    }
}
