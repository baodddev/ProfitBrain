using ProfitBrain.Api.Authorization;

namespace ProfitBrain.Api.Endpoints;

internal static class ApiEndpoints
{
    public static void MapApiV1(this IEndpointRouteBuilder app)
    {
        var api = app.MapGroup("/api/v1")
            .RequireAuthorization()
            .RequireScope(Scopes.Api);

        api.MapMeEndpoints();
        api.MapUserEndpoints();
        api.MapDatasetEndpoints();
        api.MapAnalyticsEndpoints();
        api.MapAnalysisEndpoints();
        api.MapNotificationEndpoints();
        api.MapReportEndpoints();
        api.MapAuditEndpoints();
    }
}
