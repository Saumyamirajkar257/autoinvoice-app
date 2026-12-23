import React, { useEffect, useState, useRef } from 'react'
import { Maximize2, Minimize2, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, Box } from 'lucide-react'
import { api } from './api'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
export default function Preview({ url = '/preview', body }) {
  const [page, turn] = useState(1),
    [count, total] = useState(1),
    [zoom, scale] = useState(100),
    [full, expand] = useState(false),
    [tilt, perspective] = useState(false)
  const [message, note] = useState('Preparing A4 preview…'),
    canvas = useRef(),
    container = useRef()
  const payload = JSON.stringify(body)
  useEffect(() => {
    const abort = new AbortController()
    let task
    const timer = setTimeout(
      async () => {
        try {
          const blob = await api(url, body, body ? 'POST' : 'GET', abort.signal)
          const lib = await import('pdfjs-dist')
          if (abort.signal.aborted) return
          lib.GlobalWorkerOptions.workerSrc = worker
          task = lib.getDocument({ data: await blob.arrayBuffer(), isEvalSupported: false })
          const pdf = await task.promise
          if (page > pdf.numPages) {
            turn(1)
            return
          }
          const sheet = await pdf.getPage(page)
          const viewport = sheet.getViewport({ scale: 2 })
          const tmp = document.createElement('canvas')
          tmp.width = viewport.width
          tmp.height = viewport.height
          await sheet.render({ canvas: tmp, canvasContext: tmp.getContext('2d'), viewport }).promise
          if (abort.signal.aborted) return
          total(pdf.numPages)
          const c = canvas.current
          if (!c) return
          c.width = tmp.width
          c.height = tmp.height
          c.getContext('2d').drawImage(tmp, 0, 0)
          note('')
        } catch (e) {
          if (!abort.signal.aborted) note(e.message)
        }
      },
      body ? 480 : 0,
    )
    return () => {
      clearTimeout(timer)
      abort.abort()
      task?.destroy()
    }
  }, [url, payload, page])
  useEffect(() => {
    function exit() {
      if (!document.fullscreenElement) expand(false)
    }
    document.addEventListener('fullscreenchange', exit)
    return () => document.removeEventListener('fullscreenchange', exit)
  }, [])
  return (
    <div ref={container} className={'preview ' + (full ? 'full' : '')}>
      <div className="row tools">
        <button aria-label="Previous page" disabled={page <= 1} onClick={() => turn(page - 1)}>
          <ChevronLeft />
        </button>
        {page} / {count}
        <button aria-label="Next page" disabled={page >= count} onClick={() => turn(page + 1)}>
          <ChevronRight />
        </button>
        <button aria-label="Zoom out" disabled={zoom <= 50} onClick={() => scale(zoom - 25)}>
          <ZoomOut />
        </button>
        {zoom}%
        <button aria-label="Zoom in" disabled={zoom >= 225} onClick={() => scale(zoom + 25)}>
          <ZoomIn />
        </button>
        <button
          aria-label="Perspective view"
          aria-pressed={tilt}
          onClick={() => perspective(!tilt)}
        >
          <Box />
        </button>
        <button
          aria-label="Full screen"
          onClick={() => {
            expand(!full)
            if (document.fullscreenElement) document.exitFullscreen()
            else if (!full) container.current.requestFullscreen?.().catch(() => {})
          }}
        >
          {full ? <Minimize2 /> : <Maximize2 />}
        </button>
      </div>
      {message && <p role="status">{message}</p>}
      <div className="paperwell">
        <canvas
          ref={canvas}
          aria-label={'A4 document page ' + page}
          style={{
            width: zoom + '%',
            transform: tilt ? 'rotateY(-14deg) rotateX(6deg)' : 'none',
            opacity: message?.length ? 0.35 : 1,
          }}
          onPointerMove={(e) => {
            if (tilt && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
              const r = e.currentTarget.getBoundingClientRect()
              e.currentTarget.style.transform =
                'rotateY(' +
                (((e.clientX - r.left) / r.width) * 36 - 18) +
                'deg) rotateX(' +
                (10 - ((e.clientY - r.top) / r.height) * 20) +
                'deg)'
            }
          }}
        />
      </div>
    </div>
  )
}
