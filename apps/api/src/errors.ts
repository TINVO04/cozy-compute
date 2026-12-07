export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
    public readonly retryAfterSec?: number,
  ) {
    super(message);
  }
}

export const badRequest = (code: string, message: string, details?: unknown) =>
  new AppError(400, code, message, details);
export const unauthorized = (message = 'Please sign in to continue.') =>
  new AppError(401, 'unauthorized', message);
export const forbidden = (message = 'You do not have permission to do that.') =>
  new AppError(403, 'forbidden', message);
export const notFound = (message = 'Not found.') => new AppError(404, 'not_found', message);
export const conflict = (code: string, message: string, details?: unknown) =>
  new AppError(409, code, message, details);
export const rateLimited = (retryAfterSec: number, bucket: string, message?: string) => {
  const sec = Math.max(1, Math.ceil(retryAfterSec));
  return new AppError(
    429,
    'rate_limited',
    message ?? `Bạn thao tác quá nhanh — vui lòng thử lại sau ${sec} giây.`,
    { retryAfterSec: sec, bucket },
    sec,
  );
};
export const accountLocked = (retryAfterSec: number, message?: string) => {
  const sec = Math.max(1, Math.ceil(retryAfterSec));
  return new AppError(
    429,
    'account_locked',
    message ?? `Tài khoản tạm thời bị khóa do đăng nhập sai nhiều lần. Vui lòng thử lại sau ${sec} giây.`,
    { retryAfterSec: sec },
    sec,
  );
};
export const ipBlockedError = (retryAfterSec: number, reason?: string) => {
  const sec = Math.max(1, Math.ceil(retryAfterSec));
  return new AppError(
    403,
    'ip_blocked',
    reason
      ? `Địa chỉ IP tạm thời bị chặn (${reason}). Thử lại sau ${sec} giây.`
      : `Địa chỉ IP tạm thời bị chặn. Vui lòng thử lại sau ${sec} giây.`,
    { retryAfterSec: sec, reason },
    sec,
  );
};
export const accountBlockedError = (retryAfterSec: number, reason?: string) => {
  const sec = Math.max(1, Math.ceil(retryAfterSec));
  return new AppError(
    403,
    'account_blocked',
    reason
      ? `Tài khoản đang bị hạn chế truy cập (${reason}). Thử lại sau ${sec} giây.`
      : `Tài khoản đang bị hạn chế truy cập. Vui lòng thử lại sau ${sec} giây.`,
    { retryAfterSec: sec, reason },
    sec,
  );
};
export const otpLockedError = () =>
  new AppError(
    400,
    'otp_locked',
    'Mã OTP đã bị vô hiệu hóa do nhập sai quá nhiều lần. Vui lòng yêu cầu gửi mã mới.',
    { maxAttempts: 5 },
  );
