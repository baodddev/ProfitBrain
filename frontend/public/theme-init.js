// Đặt giao diện sáng/tối trước khi vẽ để không nháy màu; khóa trùng với src/lib/theme.ts.
// File riêng (không inline) để CSP giữ được script-src 'self'.
(function () {
  var t = null;
  try {
    t = localStorage.getItem('pb-theme');
  } catch (e) {}
  if (t !== 'light' && t !== 'dark')
    t = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = t;
})();
