import { CircleDot, Video } from 'lucide-react'
import { useCanvasRecorder } from '../hooks/useCanvasRecorder'

export function RecordClipButton({
  targetRef,
  clipName,
  className = '',
}: {
  targetRef: React.RefObject<HTMLElement | null>
  clipName: string
  className?: string
}) {
  const { recording, elapsedSec, statusMsg, toggleRecording } = useCanvasRecorder(
    targetRef,
    clipName
  )

  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={toggleRecording}
        title="Record live 3D simulation clip for presentations and walkthroughs"
        className={`inline-flex items-center gap-1.5 rounded-sm px-2.5 py-1 text-[11px] font-semibold transition ${
          recording
            ? 'animate-pulse bg-[#e4002b] text-white'
            : 'border border-white/20 bg-black text-white hover:border-[#e4002b]'
        } ${className}`}
      >
        {recording ? (
          <CircleDot className="h-3 w-3" />
        ) : (
          <Video className="h-3 w-3 text-[#e4002b]" />
        )}
        {recording ? `Stop (${elapsedSec}s)` : 'Record Clip'}
      </button>
      {statusMsg && (
        <span className="rounded-sm border border-emerald-400/40 bg-black/85 px-2 py-0.5 font-mono-telemetry text-[10px] text-emerald-300">
          {statusMsg}
        </span>
      )}
    </div>
  )
}
