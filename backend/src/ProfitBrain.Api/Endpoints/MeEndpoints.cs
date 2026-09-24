using MediatR;
using ProfitBrain.Application.Me;

namespace ProfitBrain.Api.Endpoints;

internal static class MeEndpoints
{
    public static void MapMeEndpoints(this RouteGroupBuilder api)
    {
        var me = api.MapGroup("/me").WithTags("Me");

        me.MapGet("/", (ISender sender, CancellationToken ct) => sender.Send(new GetMeQuery(), ct))
            .WithSummary("Thông tin user, tenant, role và permission hiệu lực");

        me.MapPut("/profile", async (UpdateProfileCommand command, ISender sender, CancellationToken ct) =>
        {
            await sender.Send(command, ct);
            return Results.NoContent();
        });

        me.MapGet("/sessions", (ISender sender, CancellationToken ct) => sender.Send(new GetMySessionsQuery(), ct))
            .WithSummary("Các phiên đăng nhập đang hiệu lực");

        me.MapDelete("/sessions/{id}", async (string id, ISender sender, CancellationToken ct) =>
        {
            await sender.Send(new RevokeMySessionCommand(id), ct);
            return Results.NoContent();
        }).WithSummary("Thu hồi một phiên đăng nhập");
    }
}
