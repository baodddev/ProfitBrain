/** RFC 9457. Với 404/403/409 backend đặt message ở `title`; 400 có `errors` theo tên field camelCase. */
export interface ProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  traceId?: string;
  errors?: Record<string, string[]>;
}

export class ApiError extends Error {
  readonly status: number;
  readonly problem: ProblemDetails;
  readonly retryAfterSeconds?: number;
  /** Header `X-Correlation-ID` của backend; vẫn có khi body không phải ProblemDetails (lỗi từ proxy/middleware). */
  readonly correlationId?: string;

  constructor(
    status: number,
    problem: ProblemDetails = {},
    retryAfterSeconds?: number,
    correlationId?: string,
  ) {
    super(problem.title ?? `HTTP ${status}`);
    this.status = status;
    this.problem = problem;
    this.retryAfterSeconds = retryAfterSeconds;
    this.correlationId = correlationId;
    this.name = 'ApiError';
  }

  get fieldErrors(): Record<string, string[]> {
    return this.problem.errors ?? {};
  }
}

export async function toApiError(res: Response): Promise<ApiError> {
  let problem: ProblemDetails = {};
  const text = await res.text().catch(() => '');
  if (text) {
    try {
      problem = JSON.parse(text) as ProblemDetails;
    } catch {
      // Body không phải JSON (vd. trang lỗi của proxy): bỏ qua, dùng thông báo theo status.
    }
  }
  const retryAfter = Number(res.headers.get('Retry-After'));
  return new ApiError(
    res.status,
    problem,
    Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
    res.headers.get('X-Correlation-ID') ?? undefined,
  );
}

export function errorMessage(err: unknown): string {
  if (!(err instanceof ApiError)) return 'Đã có lỗi không mong muốn. Vui lòng thử lại.';
  const { status, problem } = err;
  if (status === 0) return 'Không kết nối được máy chủ. Kiểm tra mạng và thử lại.';
  if (status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
  if (status === 403)
    return problem.title && problem.type?.endsWith('/forbidden')
      ? problem.title
      : 'Bạn không có quyền thực hiện thao tác này.';
  if (status === 413) return 'File vượt quá giới hạn 50 MB.';
  if (status === 429) {
    if (problem.title) return problem.title;
    return err.retryAfterSeconds
      ? `Thao tác quá nhanh. Vui lòng thử lại sau ${err.retryAfterSeconds} giây.`
      : 'Thao tác quá nhanh hoặc đã hết hạn mức. Vui lòng thử lại sau.';
  }
  if (status === 503)
    return `Dịch vụ tạm thời gián đoạn. Vui lòng thử lại sau ${err.retryAfterSeconds ?? 30} giây.`;
  if (status >= 500) {
    const ref = problem.traceId ?? err.correlationId;
    return ref ? `Lỗi hệ thống (mã tra cứu: ${ref}).` : 'Lỗi hệ thống. Vui lòng thử lại sau.';
  }
  return problem.title ?? `Yêu cầu thất bại (HTTP ${status}).`;
}
