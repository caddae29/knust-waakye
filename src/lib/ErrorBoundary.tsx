import { Component, type ErrorInfo, type ReactNode } from 'react'

/**
 * Catches a crash inside one part of the page (one phone) so the rest keeps working,
 * and offers a way back instead of a blank screen.
 */
export default class ErrorBoundary extends Component<{ children: ReactNode; label?: string }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[crash${this.props.label ? ` in ${this.props.label}` : ''}]`, error, info.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div role="alert" className="flex h-full flex-col overflow-y-auto items-center justify-center gap-4 bg-cream px-6 text-center">
        <span className="font-display text-[26px] font-extrabold">Something went wrong</span>
        <p className="text-[16px] text-ink-2">This screen hit a problem. Your orders are safe. Try again, or reload the page.</p>
        {import.meta.env.DEV && <pre className="max-h-32 w-full overflow-auto rounded-xl bg-white p-3 text-left text-[12px] text-alarm">{this.state.error.message}</pre>}
        <div className="flex w-full flex-col gap-2">
          <button type="button" onClick={() => this.setState({ error: null })} className="min-h-14 rounded-[20px] bg-terra text-[18px] font-bold text-white">Try again</button>
          <button type="button" onClick={() => window.location.reload()} className="min-h-14 rounded-[20px] bg-white text-[18px] font-bold text-ink">Reload page</button>
        </div>
      </div>
    )
  }
}
