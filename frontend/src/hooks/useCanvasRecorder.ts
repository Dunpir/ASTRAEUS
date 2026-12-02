import { useEffect, useRef, useState } from 'react'

/**
 * Capture one or two live WebGL canvases inside a container element into a downloadable video clip.
 * Composites side-by-side canvases automatically so dual-viewport comparisons export cleanly.
 */
export function useCanvasRecorder(
  containerRef: React.RefObject<HTMLElement | null>,
  clipName = 'astraeus-sim'
) {
  const [recording, setRecording] = useState(false)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const recorderRef = useRef<MediaRecorder | null>(null)
  const rafRef = useRef<number>(0)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const cleanup = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
    }
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
  }

  useEffect(() => cleanup, [])

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop()
    }
    cleanup()
    setRecording(false)
  }

  const startRecording = () => {
    if (recording) {
      stopRecording()
      return
    }
    const container = containerRef.current
    if (!container) return

    const canvases = Array.from(container.querySelectorAll('canvas'))
    if (canvases.length === 0 || typeof MediaRecorder === 'undefined') {
      setStatusMsg('Video capture not supported in this browser')
      return
    }

    const outCanvas = document.createElement('canvas')
    const isDual = canvases.length >= 2
    outCanvas.width = isDual ? 1280 : Math.min(1280, Math.max(640, canvases[0].width || 960))
    outCanvas.height = isDual ? 560 : Math.min(720, Math.max(420, canvases[0].height || 540))
    const ctx = outCanvas.getContext('2d')
    if (!ctx) return

    const drawFrame = () => {
      ctx.fillStyle = '#04060b'
      ctx.fillRect(0, 0, outCanvas.width, outCanvas.height)
      if (isDual) {
        const halfW = outCanvas.width / 2 - 1
        ctx.drawImage(canvases[0], 0, 0, halfW, outCanvas.height)
        ctx.drawImage(canvases[1], halfW + 2, 0, halfW, outCanvas.height)
        ctx.fillStyle = 'rgba(255,255,255,0.22)'
        ctx.fillRect(halfW, 0, 2, outCanvas.height)
        ctx.fillStyle = 'rgba(0,0,0,0.72)'
        ctx.fillRect(14, 14, 178, 28)
        ctx.fillRect(halfW + 16, 14, 158, 28)
        ctx.font = 'bold 12px sans-serif'
        ctx.fillStyle = '#ff6b81'
        ctx.fillText('WITHOUT ASTRAEUS', 24, 32)
        ctx.fillStyle = '#34d399'
        ctx.fillText('WITH ASTRAEUS', halfW + 26, 32)
      } else {
        ctx.drawImage(canvases[0], 0, 0, outCanvas.width, outCanvas.height)
      }
      ctx.fillStyle = 'rgba(255,255,255,0.7)'
      ctx.font = 'bold 11px monospace'
      ctx.fillText('ASTRAEUS // ASTRAGUARD MISSION CONTROL', 14, outCanvas.height - 14)
      rafRef.current = requestAnimationFrame(drawFrame)
    }
    drawFrame()

    if (typeof outCanvas.captureStream !== 'function') {
      cleanup()
      setStatusMsg('captureStream unavailable in this browser')
      return
    }

    const mimeCandidates = [
      'video/mp4;codecs=avc1',
      'video/mp4',
      'video/webm;codecs=vp9',
      'video/webm',
    ]
    const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? ''

    const stream = outCanvas.captureStream(30)
    const chunks: BlobPart[] = []
    const recorder = chosenMime
      ? new MediaRecorder(stream, { mimeType: chosenMime })
      : new MediaRecorder(stream)
    recorderRef.current = recorder

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data)
    }

    recorder.onstop = () => {
      cleanup()
      const finalMime = recorder.mimeType || chosenMime || 'video/webm'
      const ext = finalMime.includes('mp4') ? 'mp4' : 'webm'
      const blob = new Blob(chunks, { type: finalMime })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${clipName}-${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.${ext}`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 4000)
      setStatusMsg(`Saved .${ext.toUpperCase()} clip`)
      setTimeout(() => setStatusMsg(null), 3500)
    }

    recorder.start(250)
    setRecording(true)
    setElapsedSec(0)
    setStatusMsg(null)
    timerRef.current = setInterval(() => {
      setElapsedSec((prev) => {
        if (prev >= 29) {
          stopRecording()
          return prev
        }
        return prev + 1
      })
    }, 1000)
  }

  return { recording, elapsedSec, statusMsg, toggleRecording: startRecording }
}
