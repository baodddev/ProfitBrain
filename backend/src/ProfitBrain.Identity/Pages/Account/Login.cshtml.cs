using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;
using ProfitBrain.Domain.Users;

namespace ProfitBrain.Identity.Pages.Account;

[AllowAnonymous]
public sealed class LoginModel(SignInManager<User> signInManager, ILogger<LoginModel> logger) : PageModel
{
    [BindProperty]
    public InputModel Input { get; set; } = new();

    [BindProperty(SupportsGet = true)]
    public string? ReturnUrl { get; set; }

    public sealed class InputModel
    {
        [Required(ErrorMessage = "Vui lòng nhập email")]
        [EmailAddress(ErrorMessage = "Email không hợp lệ")]
        public string Email { get; set; } = string.Empty;

        [Required(ErrorMessage = "Vui lòng nhập mật khẩu")]
        [DataType(DataType.Password)]
        public string Password { get; set; } = string.Empty;

        public bool RememberMe { get; set; }
    }

    public void OnGet()
    {
    }

    public async Task<IActionResult> OnPostAsync()
    {
        if (!ModelState.IsValid)
            return Page();

        // UserName = Email; khóa tài khoản sau 5 lần sai (lockoutOnFailure).
        var result = await signInManager.PasswordSignInAsync(Input.Email, Input.Password, Input.RememberMe,
            lockoutOnFailure: true);

        if (result.Succeeded)
        {
            logger.LogInformation("Đăng nhập thành công: {Email}", Input.Email);
            return LocalRedirect(Url.IsLocalUrl(ReturnUrl) ? ReturnUrl : "~/");
        }

        var message = result switch
        {
            { IsLockedOut: true } => "Tài khoản đang bị khóa. Vui lòng thử lại sau hoặc liên hệ quản trị viên.",
            { IsNotAllowed: true } => "Tài khoản chưa xác minh email.",
            { RequiresTwoFactor: true } => "Tài khoản yêu cầu xác thực hai bước (chưa hỗ trợ ở phiên bản này).",
            _ => "Email hoặc mật khẩu không đúng."
        };
        logger.LogWarning("Đăng nhập thất bại: {Email} ({Reason})", Input.Email, result);
        ModelState.AddModelError(string.Empty, message);
        return Page();
    }
}
