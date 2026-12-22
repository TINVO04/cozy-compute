import { Component, type ErrorInfo, type ReactNode } from 'react';
import { session } from '../lib/api';

/**
 * Task 70: map any caught render error to a user-facing message.
 * The auth/game transition must NEVER fail silently into a blank body —
 * every crash surfaces a visible Vietnamese message (leader directive).
 */
export function authBoundaryMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return 'Đã xảy ra lỗi không xác định khi tải màn chơi.';
}

interface AppErrorBoundaryProps {
  children: ReactNode;
  /** Called when the player chooses to sign out from the crash screen. */
  onSignedOut: () => void;
}

interface AppErrorBoundaryState {
  error: Error | null;
}

/**
 * Task 70: top-level crash guard around the authenticated game tree.
 * Without it, an uncaught render error unmounts the whole React root and the
 * player is left with a blank body and no error message (the "body rỗng im lặng"
 * reported during the Task 68/70 QA rounds).
 */
export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  override state: AppErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    // Keep the stack in the console for QA probes; the UI itself stays readable.
    console.error('[cozy] render crash caught by AppErrorBoundary', error, info.componentStack);
  }

  private handleSignOut = () => {
    session.clear();
    this.setState({ error: null });
    this.props.onSignedOut();
  };

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="crash-screen" role="alert" data-testid="crash-screen">
        <h2>Đã xảy ra lỗi hiển thị</h2>
        <p>{authBoundaryMessage(error)}</p>
        <p className="crash-hint">
          Bạn có thể thử lại bằng cách đăng xuất rồi đăng nhập lại. Tiến trình đã lưu trên máy chủ vẫn còn
          nguyên.
        </p>
        <button type="button" className="crash-signout" onClick={this.handleSignOut}>
          Đăng xuất và thử lại
        </button>
      </div>
    );
  }
}
