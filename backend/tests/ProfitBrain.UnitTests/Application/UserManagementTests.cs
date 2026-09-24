using FluentValidation;
using NSubstitute;
using ProfitBrain.Application.Common.Exceptions;
using ProfitBrain.Application.Invitations;
using ProfitBrain.Application.Roles;
using ProfitBrain.Application.Users;
using ProfitBrain.Domain.Authorization;
using ProfitBrain.Domain.Users;
using ProfitBrain.UnitTests.Support;
using Microsoft.EntityFrameworkCore;

namespace ProfitBrain.UnitTests.Application;

public class UserManagementTests : IAsyncLifetime
{
    private readonly TestApp _app = new();
    private User _adminA = null!;
    private User _viewerA = null!;
    private User _userB = null!;

    public async Task InitializeAsync()
    {
        await _app.SeedTenantsAsync();
        _adminA = await _app.AddUserAsync(TestApp.TenantA, "admin@a.test", SystemRoles.AdminId);
        _viewerA = await _app.AddUserAsync(TestApp.TenantA, "viewer@a.test", SystemRoles.ViewerId);
        _userB = await _app.AddUserAsync(TestApp.TenantB, "analyst@b.test", SystemRoles.AnalystId);
        _app.ActAs(_adminA);
    }

    public async Task DisposeAsync() => await _app.DisposeAsync();

    [Fact]
    public async Task List_users_only_returns_current_tenant()
    {
        var page = await _app.SendAsync(new ListUsersQuery());

        page.TotalCount.Should().Be(2);
        page.Items.Select(u => u.Email).Should().BeEquivalentTo(["admin@a.test", "viewer@a.test"]);
        page.Items.Single(u => u.Email == "viewer@a.test").Roles.Should().Equal(SystemRoles.Viewer);
    }

    [Fact]
    public async Task List_users_rejects_oversized_page()
    {
        var act = () => _app.SendAsync(new ListUsersQuery(PageSize: 500));

        (await act.Should().ThrowAsync<ValidationException>())
            .Which.Errors.Should().Contain(e => e.PropertyName == "pageSize");
    }

    [Fact]
    public async Task Cannot_change_status_of_user_in_another_tenant()
    {
        var act = () => _app.SendAsync(new SetUserStatusCommand(_userB.Id, UserStatus.Locked));

        await act.Should().ThrowAsync<NotFoundException>();
    }

    [Fact]
    public async Task Locking_user_sets_lockout_and_revokes_sessions()
    {
        await _app.SendAsync(new SetUserStatusCommand(_viewerA.Id, UserStatus.Locked));

        var user = await _app.WithDbAsync(db => db.Users.SingleAsync(u => u.Id == _viewerA.Id));
        user.Status.Should().Be(UserStatus.Locked);
        user.LockoutEnd.Should().Be(DateTimeOffset.MaxValue);
        user.SecurityStamp.Should().NotBe(_viewerA.SecurityStamp);
        await _app.Sessions.Received(1).RevokeAllAsync(_viewerA.Id, Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Cannot_lock_yourself()
    {
        var act = () => _app.SendAsync(new SetUserStatusCommand(_adminA.Id, UserStatus.Locked));

        await act.Should().ThrowAsync<ForbiddenAccessException>();
    }

    [Fact]
    public async Task Cannot_remove_last_active_admin()
    {
        var other = await _app.AddUserAsync(TestApp.TenantA, "admin2@a.test", SystemRoles.AdminId);
        await _app.SendAsync(new SetUserStatusCommand(other.Id, UserStatus.Locked));

        var act = () => _app.SendAsync(new AssignUserRolesCommand(_adminA.Id, [SystemRoles.ViewerId]));

        await act.Should().ThrowAsync<ConflictException>();
    }

    [Fact]
    public async Task Assigning_roles_replaces_roles_and_revokes_sessions()
    {
        await _app.SendAsync(new AssignUserRolesCommand(_viewerA.Id, [SystemRoles.AnalystId]));

        var page = await _app.SendAsync(new ListUsersQuery(Search: "viewer"));
        page.Items.Single().Roles.Should().Equal(SystemRoles.Analyst);
        await _app.Sessions.Received(1).RevokeAllAsync(_viewerA.Id, Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Non_admin_with_user_manage_cannot_grant_admin()
    {
        _app.ActAs(_adminA);
        await _app.SendAsync(new CreateRoleCommand("People Manager", null, [Permissions.UserManage]));
        _app.ActAs(_viewerA, "People Manager");

        var invite = () => _app.SendAsync(new InviteUserCommand("new@a.test", SystemRoles.AdminId));
        var assign = () => _app.SendAsync(new AssignUserRolesCommand(_viewerA.Id, [SystemRoles.AdminId]));

        await invite.Should().ThrowAsync<ForbiddenAccessException>();
        await assign.Should().ThrowAsync<ForbiddenAccessException>();
    }

    [Fact]
    public async Task Invite_rejects_email_registered_in_another_tenant()
    {
        var act = () => _app.SendAsync(new InviteUserCommand("analyst@b.test", SystemRoles.ViewerId));

        await act.Should().ThrowAsync<ConflictException>();
    }

    [Fact]
    public async Task Invitation_can_be_accepted_exactly_once()
    {
        string? link = null;
        await _app.Email.SendAsync("new@a.test", Arg.Any<string>(),
            Arg.Do<string>(body => link = body), Arg.Any<CancellationToken>());

        await _app.SendAsync(new InviteUserCommand("new@a.test", SystemRoles.AnalystId));
        var token = System.Text.RegularExpressions.Regex.Match(link!, "token=([^\"&]+)").Groups[1].Value;
        token = Uri.UnescapeDataString(token);

        var info = await _app.SendAsync(new GetInvitationQuery(token));
        info.Should().NotBeNull();
        info!.TenantName.Should().Be("Tenant A");

        var userId = await _app.SendAsync(new AcceptInvitationCommand(token, "New User", "a-long-password-123"));

        var created = await _app.WithDbAsync(db => db.Users.SingleAsync(u => u.Id == userId));
        created.TenantId.Should().Be(TestApp.TenantA);
        created.EmailConfirmed.Should().BeTrue();
        (await _app.SendAsync(new ListUsersQuery(Search: "new@"))).Items.Single().Roles
            .Should().Equal(SystemRoles.Analyst);

        var again = () => _app.SendAsync(new AcceptInvitationCommand(token, "Someone", "another-password-456"));
        await again.Should().ThrowAsync<ValidationException>();
        (await _app.SendAsync(new GetInvitationQuery(token))).Should().BeNull();
    }

    [Fact]
    public async Task Accepting_invitation_enforces_password_policy()
    {
        string? link = null;
        await _app.Email.SendAsync("short@a.test", Arg.Any<string>(),
            Arg.Do<string>(body => link = body), Arg.Any<CancellationToken>());
        await _app.SendAsync(new InviteUserCommand("short@a.test", SystemRoles.ViewerId));
        var token = Uri.UnescapeDataString(
            System.Text.RegularExpressions.Regex.Match(link!, "token=([^\"&]+)").Groups[1].Value);

        var act = () => _app.SendAsync(new AcceptInvitationCommand(token, "Short", "short"));

        (await act.Should().ThrowAsync<ValidationException>())
            .Which.Errors.Should().Contain(e => e.PropertyName == "password");
    }

    [Fact]
    public async Task System_roles_cannot_be_modified()
    {
        var act = () => _app.SendAsync(new UpdateRoleCommand(SystemRoles.ViewerId, "Viewer Plus", null, []));

        await act.Should().ThrowAsync<ForbiddenAccessException>();
    }

    [Theory]
    [InlineData("admin")]
    [InlineData("x")]
    public async Task Role_name_rules_are_validated(string name)
    {
        var act = () => _app.SendAsync(new CreateRoleCommand(name, null, []));

        await act.Should().ThrowAsync<ValidationException>();
    }

    [Fact]
    public async Task Role_rejects_unknown_permission()
    {
        var act = () => _app.SendAsync(new CreateRoleCommand("Ops", null, ["root.everything"]));

        (await act.Should().ThrowAsync<ValidationException>())
            .Which.Errors.Should().Contain(e => e.PropertyName.StartsWith("permissions"));
    }

    [Fact]
    public async Task Same_custom_role_name_allowed_in_different_tenants_but_not_twice_in_one()
    {
        await _app.SendAsync(new CreateRoleCommand("Finance", null, [Permissions.ReportRead]));
        var duplicate = () => _app.SendAsync(new CreateRoleCommand("finance", null, []));
        await duplicate.Should().ThrowAsync<ConflictException>();

        _app.ActAs(_userB);
        var inB = await _app.SendAsync(new CreateRoleCommand("Finance", null, []));
        inB.IsSystem.Should().BeFalse();

        (await _app.SendAsync(new ListRolesQuery())).Select(r => r.Name)
            .Should().BeEquivalentTo([SystemRoles.Admin, SystemRoles.Analyst, SystemRoles.Viewer, "Finance"]);
    }
}
