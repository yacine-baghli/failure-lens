import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ChevronLeft, ChevronRight, Download, StepBack, StepForward } from 'lucide-react'
import { Modal } from '../Modal'
import { download, pad, type Draft } from '../data'
import type { Attempt } from './Device'
import { Filmstrip, ModelVotes, RunViews, titleFor } from './VisualReading'
import { moments, readView, sampleFrames, decision, type Pair, type Verdict } from './observe'

type Note = { attempt?: Attempt; vote?: Verdict; at?: number; comment?: string }
const votes: Verdict[] = ['complete', 'incomplete', 'unclear']

function VideoItem({
  clip,
  task,
  note,
  mark,
  working,
}: {
  clip: File
  task: string
  note: Note
  mark: (n: Note) => void
  working: (b: boolean) => void
}) {
  const player = useRef<HTMLVideoElement>(null)
  const [frames, show] = useState<Blob[]>([])
  const [problem, fail] = useState(false)
  const [blind, hide] = useState(true)
  const [times, index] = useState<number[]>([])
  const [at, head] = useState(0)
  const frame = Math.max(
    0,
    times.findLastIndex((t) => t <= at + 0.0001),
  )
  function step(delta: number) {
    const el = player.current!
    const to = Math.max(
      0,
      Math.min(times.length - 1, times.findLastIndex((t) => t <= el.currentTime + 0.0001) + delta),
    )
    const time = times[to]
    el.pause()
    if (Number.isFinite(time) && Number.isFinite(el.duration)) {
      el.currentTime = Math.min(el.duration - 0.0001, time + 0.0002)
      head(el.currentTime)
    }
  }
  useEffect(() => {
    const url = URL.createObjectURL(clip),
      el = player.current!,
      control = new AbortController()
    el.src = url
    void import('./frameIndex')
      .then((m) => m.frameIndex(clip, control.signal))
      .then((t) => {
        if (!control.signal.aborted) index(t)
      })
      .catch(() => {
        /* Some browser decoders support extra formats. Keep the native scrubber. */
      })
    sampleFrames(clip, control.signal).then(
      (images) => {
        if (!control.signal.aborted) show(images)
      },
      () => {
        if (!control.signal.aborted) fail(true)
      },
    )
    return () => {
      control.abort()
      el.removeAttribute('src')
      URL.revokeObjectURL(url)
    }
  }, [clip])
  return (
    <div className="review-desk">
      <div>
        <video
          ref={player}
          controls
          playsInline
          muted
          aria-label="Original video"
          preload="auto"
          onTimeUpdate={(e) => head(e.currentTarget.currentTime)}
          onSeeked={(e) => head(e.currentTarget.currentTime)}
        />
        {!!times.length && (
          <div className="packet-step">
            <button aria-label="Previous video frame" onClick={() => step(-1)} disabled={!frame}>
              <StepBack size={14} />
            </button>
            <span>
              Frame {frame + 1} / {times.length}
            </span>
            <button
              aria-label="Next video frame"
              onClick={() => step(1)}
              disabled={frame === times.length - 1}
            >
              <StepForward size={14} />
            </button>
            <span>{times[frame].toFixed(3)} s</span>
          </div>
        )}
        {problem ? (
          <p className="fine-print">
            Unable to extract frames from this video. You can still record a review.
          </p>
        ) : frames.length ? (
          <Filmstrip
            frames={frames}
            select={(i) => {
              const el = player.current!
              el.pause()
              if (Number.isFinite(el.duration))
                el.currentTime = i === 3 ? Math.max(0, el.duration - 0.001) : moments[i] * el.duration
            }}
          />
        ) : (
          <p className="fine-print">Preparing the four views…</p>
        )}
        <div className="my-grade">
          <h3>Your call</h3>
          <div className="device-tabs" role="group" aria-label="Your review">
            {votes.map((v) => (
              <button
                key={v}
                aria-pressed={note.vote === v}
                onClick={() => mark({ vote: note.vote === v ? undefined : v })}
              >
                {v === 'unclear' ? 'Unsure' : titleFor(v)}
              </button>
            ))}
          </div>
          <label htmlFor="clip-note">
            What happened?
            <button
              className="device-link"
              onClick={() => mark({ at: +player.current!.currentTime.toFixed(3) })}
            >
              {note.at === undefined ? 'Mark this time' : 'Move mark · ' + note.at.toFixed(2) + ' s'}
            </button>
          </label>
          <textarea
            id="clip-note"
            rows={2}
            value={note.comment ?? ''}
            onChange={(e) => mark({ comment: e.target.value })}
            maxLength={600}
            placeholder="Optional note, e.g. slipped at the rim"
          />
        </div>
      </div>
      <div>
        {note.attempt && (!blind || note.vote) ? (
          <ModelVotes attempt={note.attempt} />
        ) : (
          <>
            <h3>Second opinion</h3>
            <p>
              Show Chrome’s model the end of the clip, then four frames in sequence. It receives the
              images and task, with your review hidden.
            </p>
            <p>Use this to pick a moment to investigate. The model can confidently misread a scene.</p>
            {note.attempt && (
              <button className="device-link" onClick={() => hide(false)}>
                Show last result
              </button>
            )}
          </>
        )}
        {!!frames.length && (
          <RunViews
            task={task}
            frames={frames}
            working={working}
            runLabel={note.attempt ? 'Run both views again' : 'Check both views'}
            done={(attempt) => {
              mark({ attempt })
              hide(false)
            }}
          />
        )}
      </div>
    </div>
  )
}

export function VideoReview({
  draft,
  back,
  close,
}: {
  draft: Draft
  back: () => void
  close: () => void
}) {
  const [index, select] = useState(0)
  const [notes, set] = useState<Note[]>(() => draft.files.map(() => ({})))
  const [running, busy] = useState(false)
  const {
    files,
    batch: { task },
  } = draft
  const clip = files[index]
  const mark = (n: Note) => set((old) => old.map((item, i) => (i === index ? { ...item, ...n } : item)))
  const count = files.length
  function save() {
    const data = files.map((file, i) => {
      const note = notes[i],
        attempt = note.attempt
      const inspected = attempt?.receipts.map(readView) as Pair | undefined
      return {
        video: file.name,
        manual: note.vote ?? 'unreviewed',
        success: !note.vote || note.vote === 'unclear' ? undefined : note.vote === 'complete',
        markedSeconds: note.at,
        comment: note.comment,
        observation: inspected ? decision(inspected) : undefined,
        model: attempt ? { api: 'Chrome Prompt API', ...attempt } : undefined,
      }
    })
    download('video-review.json', JSON.stringify({ task, episodes: data }, null, 2), 'application/json')
  }
  return (
    <Modal title="Video review" subtitle={task} wide onClose={close}>
      <div className="review-top">
        <button
          onClick={() => select((index + count - 1) % count)}
          aria-label="Previous clip"
          disabled={running || count === 1}
        >
          <ChevronLeft size={17} />
        </button>
        <b>
          {pad(index + 1)} / {pad(count)}
        </b>
        <button
          onClick={() => select((index + 1) % count)}
          aria-label="Next clip"
          disabled={running || count === 1}
        >
          <ChevronRight size={17} />
        </button>
        <span>{clip.name}</span>
      </div>
      <VideoItem key={index} note={notes[index]} clip={clip} task={task} mark={mark} working={busy} />
      <div className="actions">
        <button className="secondary" onClick={back} disabled={running}>
          <ArrowLeft size={14} />
          Files
        </button>
        <button className="primary" disabled={running} onClick={save}>
          <Download size={15} />
          Export review
        </button>
      </div>
      <p className="fine-print">
        Reviews stay in memory until you leave this viewer. Export includes notes and model responses.
        Attach the videos again to use these labels with a trajectory log.
      </p>
    </Modal>
  )
}
