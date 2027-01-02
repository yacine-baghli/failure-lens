import { useRef, useState } from 'react'
import { ArrowRight, ArrowUpRight, Captions, CirclePlay, Download, Play } from 'lucide-react'
import { base, repository } from './data'
import chapters from './chapters.json'
import film from './film.json'
const length = Math.round(film.frames / film.fps)
// Keep cached movies and their cue sheets on the same edit.
const filmFile = (name: string) => base(name) + '?cut=' + film.revision

function clock(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
}

// On a phone the playback controls push the last subtitle over the QR.
// Position it between the wordmark and code while the player is narrow.
function positionLastLine(track: HTMLTrackElement | null) {
  const player = track?.parentElement
  if (!track || !player) return
  const update = () => {
    const cues = track.track.cues
    if (!cues?.length) return
    const last = cues[cues.length - 1] as VTTCue
    const narrow = player.clientWidth < 600
    last.snapToLines = !narrow
    last.line = narrow ? 39 : 'auto'
  }
  const observer = new ResizeObserver(update)
  observer.observe(player)
  track.addEventListener('load', update)
  return () => {
    observer.disconnect()
    track.removeEventListener('load', update)
  }
}

export function Demo({ open }: { open: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [position, setPosition] = useState(0)
  const [failed, setFailed] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [started, setStarted] = useState(false)
  const selected = chapters.findLastIndex((c) => c.start <= position + 0.001)
  async function seek(seconds: number) {
    const el = video.current
    if (!el) return
    el.currentTime = seconds
    setPosition(seconds)
    if (window.matchMedia('(max-width:900px)').matches) el.scrollIntoView({ block: 'nearest' })
    try {
      await el.play()
    } catch {
      setPlaying(false)
    }
  }
  return (
    <main className="shell watch">
      <div className="eyebrow">
        <CirclePlay size={17} />
        Product demo
      </div>
      <div className="watch-title">
        <h1>A perfect score for a failed placement</h1>
        <button className="primary" onClick={open}>
          Try the experiment <ArrowRight size={16} />
        </button>
      </div>
      <div className="watch-grid">
        <section>
          <div className="watch-screen">
            <video
              ref={video}
              aria-label="Failure Lens walkthrough"
              preload="metadata"
              playsInline
              poster={base('demo.webp')}
              src={filmFile('demo-clean.mp4')}
              controls={started}
              onTimeUpdate={(e) => setPosition(e.currentTarget.currentTime)}
              onPlay={(e) => {
                const english = e.currentTarget.textTracks[0]
                if (!started && english) english.mode = 'showing'
                setStarted(true)
                setPlaying(true)
              }}
              onPause={() => setPlaying(false)}
              onError={() => setFailed(true)}
            >
              <track
                ref={positionLastLine}
                src={filmFile('demo.vtt')}
                kind="captions"
                srcLang="en"
                label="English"
                default
              />
            </video>
            {!started && !failed && (
              <button
                type="button"
                className="start-film"
                aria-label="Play the film"
                onClick={() => {
                  void seek(0)
                  requestAnimationFrame(() => video.current?.focus({ preventScroll: true }))
                }}
              >
                <span>
                  <Play aria-hidden="true" fill="currentColor" />
                </span>
              </button>
            )}
            {failed && (
              <div role="alert">
                Playback is unavailable. Download the video or open the transcript below.
              </div>
            )}
          </div>
          <div className="watch-info">
            <span>
              {Math.floor(length / 60)} min {length % 60} s · English · 1080p
            </span>
            <div className="text-links">
              <a href={filmFile('demo.mp4')} download="Failure-Lens.mp4">
                <Download size={15} />
                Subtitled MP4
              </a>
              <a
                href={filmFile('demo.srt')}
                download="Failure-Lens.en.srt"
                aria-label="English subtitles (SRT)"
              >
                <Captions size={17} />
                SRT
              </a>
              <a
                href={filmFile('demo.vtt')}
                download="Failure-Lens.en.vtt"
                aria-label="English subtitles (VTT)"
              >
                VTT
              </a>
            </div>
          </div>
        </section>
        <aside className="panel chapters">
          <h2>Chapters</h2>
          {chapters.map((chapter, i) => (
            <button
              key={chapter.start}
              onClick={() => seek(chapter.start)}
              aria-current={i === selected ? 'true' : undefined}
            >
              <span>{clock(chapter.start)}</span>
              {chapter.title}
              {i === selected && playing && <Play size={12} fill="currentColor" />}
            </button>
          ))}
        </aside>
      </div>
      <a className="film-challenge" href="#repair">
        <span>Can you fix the reward in two checks?</span>
        <b>
          Try the repair <ArrowRight size={16} />
        </b>
      </a>
      <section className="reading watch-note">
        <h2>Reproduce the timing experiment</h2>
        <p>
          In the <a href="#repair">repair challenge</a>, choose <b>Gemini’s pick</b> and apply its
          suggestion. The next one fails. Open Gemini’s reply to the rejection and compare the two speed
          traces. The film follows the first saved run with logs. Download <b>Python tests</b> to check
          your own solution against all 672 simulated attempts.
        </p>
        <p>
          Want to break the fix from the film? <a href="#repair/72/lower">Let the gripper move down</a>.
          Compare the scores, then raise the cube by one millimeter.
        </p>
        <p>
          Open the <a href="#lab">reward lab</a> and choose <b>Open over tray</b>. Pause at the end of
          trial 01 and check the gap below the cube. Switch to <b>Settle for 500 ms</b>, add 180 ms of
          lag, then retrain. All 48 test pairs run in your browser.
        </p>
        <p>
          The opening cup handoff illustrates an assistive task. The cube close-ups follow simulated
          trajectories. The <a href="#field">wrist footage</a> is real. Stanford HELM supplied the two
          video grades. The on-device segment shows a Chrome Prompt API run with the wait shortened. The
          selectable rules are saved Gemini Nano responses.
        </p>
        <details>
          <summary>Read the transcript</summary>
          {chapters.map((c) => (
            <div key={c.start}>
              <button className="text-link" onClick={() => seek(c.start)}>
                {clock(c.start)} · {c.title}
              </button>
              <p>{c.text}</p>
            </div>
          ))}
        </details>
        <a
          className="text-link"
          href={repository + '/blob/main/docs/demo.md'}
          target="_blank"
          rel="noreferrer"
        >
          Shot list and production notes <ArrowUpRight size={15} />
        </a>
      </section>
    </main>
  )
}
