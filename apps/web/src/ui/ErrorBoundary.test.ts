// Task 70: unit tests for the app crash guard + error message mapping.
import { describe, expect, it } from 'vitest';
import { ApiError } from '../lib/api';
import { AppErrorBoundary, authBoundaryMessage } from './ErrorBoundary';

describe('authBoundaryMessage', () => {
  it('passes through a plain Error message', () => {
    expect(authBoundaryMessage(new Error('Không tải được khu vực'))).toBe('Không tải được khu vực');
  });

  it('passes through an ApiError message (network/server failures stay readable)', () => {
    const err = new ApiError(0, 'offline', 'Không thể kết nối đến máy chủ game.');
    expect(authBoundaryMessage(err)).toBe('Không thể kết nối đến máy chủ game.');
  });

  it('falls back to a Vietnamese default for non-Error throws', () => {
    expect(authBoundaryMessage(undefined)).toBe('Đã xảy ra lỗi không xác định khi tải màn chơi.');
    expect(authBoundaryMessage({ boom: true })).toBe('Đã xảy ra lỗi không xác định khi tải màn chơi.');
    expect(authBoundaryMessage(new Error())).toBe('Đã xảy ra lỗi không xác định khi tải màn chơi.');
  });
});

describe('AppErrorBoundary', () => {
  it('derives crash state from any thrown Error', () => {
    const err = new Error('render boom');
    expect(AppErrorBoundary.getDerivedStateFromError(err)).toEqual({ error: err });
  });
});
