using MediatR;
using ProfitBrain.Api.Authorization;
using ProfitBrain.Application.Roles;
using ProfitBrain.Application.Users;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Domain.Users;

namespace ProfitBrain.Api.Endpoints;

internal sealed record AssignRolesRequest(IReadOnlyList<Guid> RoleIds);

internal sealed record SetStatusRequest(UserStatus Status);

internal sealed record RoleRequest(string Name, string? Description, IReadOnlyList<string> Permissions);

internal static class UserEndpoints
{
    public static void MapUserEndpoints(this RouteGroupBuilder api)
    {
        var users = api.MapGroup("/users").WithTags("Users").RequirePermission(Permissions.UserManage);

        users.MapGet("/", ([AsParameters] ListUsersQuery query, ISender sender, CancellationToken ct) =>
            sender.Send(query, ct));

        users.MapPost("/invitations", async (InviteUserCommand command, ISender sender, CancellationToken ct) =>
            TypedResults.Created((string?)null, await sender.Send(command, ct)));

        users.MapPut("/{id:guid}/roles", async (Guid id, AssignRolesRequest body, ISender sender, CancellationToken ct) =>
        {
            await sender.Send(new AssignUserRolesCommand(id, body.RoleIds ?? []), ct);
            return Results.NoContent();
        });

        users.MapPut("/{id:guid}/status", async (Guid id, SetStatusRequest body, ISender sender, CancellationToken ct) =>
        {
            await sender.Send(new SetUserStatusCommand(id, body.Status), ct);
            return Results.NoContent();
        }).WithSummary("Khóa / mở khóa (khóa sẽ thu hồi toàn bộ phiên)");

        var roles = api.MapGroup("/roles").WithTags("Roles").RequirePermission(Permissions.UserManage);

        roles.MapGet("/", (ISender sender, CancellationToken ct) => sender.Send(new ListRolesQuery(), ct));

        roles.MapGet("/{id:guid}", (Guid id, ISender sender, CancellationToken ct) => sender.Send(new GetRoleQuery(id), ct));

        roles.MapPost("/", async (RoleRequest body, ISender sender, CancellationToken ct) =>
        {
            var role = await sender.Send(new CreateRoleCommand(body.Name, body.Description, body.Permissions ?? []), ct);
            return TypedResults.Created($"/api/v1/roles/{role.Id}", role);
        });

        roles.MapPut("/{id:guid}", (Guid id, RoleRequest body, ISender sender, CancellationToken ct) =>
            sender.Send(new UpdateRoleCommand(id, body.Name, body.Description, body.Permissions ?? []), ct));

        api.MapGet("/permissions", (ISender sender, CancellationToken ct) => sender.Send(new ListPermissionsQuery(), ct))
            .WithTags("Roles")
            .RequirePermission(Permissions.UserManage);
    }
}
