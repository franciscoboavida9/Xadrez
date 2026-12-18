import { Component, type ReactNode } from 'react';

/**
 * Shows a message instead of an empty page when something fails while drawing, such as a browser
 * that refuses to open the saved games.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <section role="alert" className="cl-panel cl-missing">
        <h1>Something went wrong</h1>
        <p>{error.message}</p>
        <button type="button" className="cl-btn cl-btn-primary" onClick={() => location.reload()}>
          Reload
        </button>
      </section>
    );
  }
}
