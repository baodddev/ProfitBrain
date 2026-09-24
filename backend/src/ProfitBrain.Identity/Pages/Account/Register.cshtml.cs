using System.ComponentModel.DataAnnotations;
using ValidationException = FluentValidation.ValidationException;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;
using ProfitBrain.Application.Invitations;

namespace ProfitBrain.Identity.Pages.Account;

/// <summary>Đăng ký chỉ qua lời mời của Admin tenant (mục 10.7).</summary>
[AllowAnonymous]
public sealed class RegisterModel(ISender sender, IConfiguration configuration) : PageModel
{
    [BindProperty(SupportsGet = true)]
    public string? Token { get; set; }

    [BindProperty]
    public InputModel Input { get; set; } = new();

    public InvitationInfoDto? Invitation { get; private set; }
    public bool Completed { get; private set; }
    public string? FrontendUrl => configuration["Frontend:BaseUrl"];

    public sealed class InputModel
    {
        [Required(ErrorMessage = "Vui lòng nhập họ tên")]
        [StringLength(200)]
        public string FullName { get; set; } = string.Empty;

        [Required(ErrorMessage = "Vui lòng nhập mật khẩu")]
        [DataType(DataType.Password)]
        public string Password { get; set; } = string.Empty;

        [Compare(nameof(Password), ErrorMessage = "Mật khẩu nhập lại không khớp")]
        [DataType(DataType.Password)]
        public string ConfirmPassword { get; set; } = string.Empty;
    }

    public async Task OnGetAsync(CancellationToken ct) =>
        Invitation = await sender.Send(new GetInvitationQuery(Token ?? string.Empty), ct);

    public async Task<IActionResult> OnPostAsync(CancellationToken ct)
    {
        Invitation = await sender.Send(new GetInvitationQuery(Token ?? string.Empty), ct);
        if (Invitation is null || !ModelState.IsValid)
            return Page();

        try
        {
            await sender.Send(new AcceptInvitationCommand(Token!, Input.FullName, Input.Password), ct);
            Completed = true;
        }
        catch (ValidationException ex)
        {
            foreach (var error in ex.Errors)
            {
                var key = error.PropertyName == "password" ? $"{nameof(Input)}.{nameof(InputModel.Password)}" : string.Empty;
                ModelState.AddModelError(key, error.ErrorMessage);
            }
        }

        return Page();
    }
}
