import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  message: string
}

export class CanvasErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('3D Canvas Error:', error, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full flex-col items-center justify-center bg-black p-8 text-center">
          <div className="glass-panel max-w-md rounded p-6">
            <AlertTriangle className="mx-auto mb-3 h-10 w-10 text-amber-400" />
            <h2 className="text-lg font-semibold text-ink-primary">3D Viewport Unavailable</h2>
            <p className="mt-2 text-sm text-ink-muted">
              WebGL encountered a rendering error: {this.state.message || 'Context lost'}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="mt-4 inline-flex items-center gap-2 rounded-sm border border-white/25 bg-white/10 px-4 py-2 text-sm font-medium text-white transition hover:bg-[#0b3d91]"
            >
              <RotateCcw className="h-4 w-4" />
              Reinitialize Viewport
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
