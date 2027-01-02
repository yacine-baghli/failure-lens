import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowUpRight, Pause, Play, RotateCcw } from 'lucide-react'
import { FrameReview } from './device/FrameReview'
import data from './field.json'
import { base, repository, type Draft } from './data'
import { parseBatch } from '../shared/input'
import type { Check } from '../shared/types'

const { clips, probes } = data
const calls = ['A only', 'B only', 'Both', 'Neither', 'Too close to call']
const tail = 6
const fieldCheck: Check = [{ signal: 'jaws_open', op: '==', value: 1, scope: 'tail', seconds: 0.5 }]
const clipUrl = (i: number) => base('field/' + clips[i].index + '.mp4')
const modelSource = (model: string) =>
  data.helm +
  `robo_reward_bench:subset=robo_arena,model=google_${model},groups=robo_arena/display_predictions.json`
export async function fieldDraft(): Promise<Draft> {
  const rows: number[][][] = await fetch(base('field/traces.json')).then((r) => r.json())
  const files = await Promise.all(
    clips.map(async (clip, i) => {
      const reply = await fetch(clipUrl(i))
      if (!reply.ok) throw Error()
      return new File([await reply.blob()], clip.index + '.mp4', { type: 'video/mp4' })
    }),
  )
  const batch = parseBatch(
    {
      task: clips[0].task,
      criterion:
        'The cup must be resting on the yellow dish, released by the gripper. Open jaws alone cannot confirm that the cup is on the correct dish.',
      rewardFn:
        '1 if both published video graders gave 5/5 at the end, else 0. The supplied task labels are human-verified.',
      signals: {
        left_dark: 'Fraction of dark pixels in a wrist-camera patch over the open left jaw.',
        right_dark: 'Fraction of dark pixels in a wrist-camera patch over the open right jaw.',
        jaws_open:
          '1 when both patches are over 75% dark. A camera-specific indicator of open jaws, not conclusive proof of release.',
      },
      episodes: clips.map((clip, i) => ({
        name: 'Wrist camera ' + (i ? 'B' : 'A'),
        video: files[i].name,
        success: clip.reference === 5,
        samples: rows[i].map(([left_dark, right_dark], j) => ({
          t: j / clip.hz,
          left_dark,
          right_dark,
          jaws_open: Number(Math.min(left_dark, right_dark) > 0.75),
          ...(j === rows[i].length - 1
            ? { reward: Number(clip.scores.every((s) => s.grade === 5)) }
            : {}),
        })),
      })),
    },
    clips.map((clip, i) => ({ name: files[i].name, duration: clip.seconds })),
  )
  return { batch, files, check: fieldCheck, title: 'Cup placement' }
}

function Footage({
  id,
  remaining,
  playing,
  reveal,
}: {
  id: number
  remaining: number
  playing: boolean
  reveal: boolean
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const clip = clips[id],
    letter = id ? 'B' : 'A',
    refGrade = clip.reference
  const [failed, setFailed] = useState(false)
  const time = Math.min(clip.seconds - 0.02, Math.max(0, clip.seconds - remaining))
  const frame = Math.floor(clip.hz * time + 1e-5)
  const open = clip.intervals.some(([a, b]) => frame >= a && frame < b)
  function sync() {
    const v = ref.current
    if (!v || !v.readyState || failed) return
    const run = playing && remaining > 0 && remaining <= clip.seconds
    if (!run && !v.paused) v.pause()
    if (Math.abs(v.currentTime - time) > (run ? 0.12 : 0.004) && (!run || !v.seeking))
      v.currentTime = time
    if (run && v.paused) void v.play().catch(() => {})
  }
  useEffect(sync, [time, playing, remaining, failed])
  return (
    <article className="wrist">
      <div className="arm-title">
        <div>
          <b className="arm-id">{letter}</b>
          <h2>Wrist camera</h2>
        </div>
        <div className="arm-score">
          <span>{clip.seconds.toFixed(1)} s</span>
        </div>
      </div>
      <div className="field-clip">
        {failed ? (
          <img src={base('field/' + clip.index + '.webp')} alt={'Last frame of trial ' + letter} />
        ) : (
          <video
            ref={ref}
            muted
            playsInline
            preload="auto"
            src={clipUrl(id)}
            poster={base('field/' + clip.index + '.webp')}
            aria-label={'Trial ' + letter + ' · ' + clip.task}
            onLoadedData={sync}
            onError={() => setFailed(true)}
          />
        )}
        {reveal && !failed && (
          <>
            <div className="probe-layer">
              {probes.map(([x, y, r, b], k) => (
                <i
                  key={k}
                  className={'probe ' + (open ? 'true' : '')}
                  style={{
                    left: x / 5.12 + '%',
                    top: y / 2.88 + '%',
                    width: (r - x) / 5.12 + '%',
                    height: (b - y) / 2.88 + '%',
                  }}
                />
              ))}
            </div>
            <div className="probe-state">{open ? 'Open jaws detected' : 'No open-jaw signal'}</div>
          </>
        )}
        <div className="clip-clock">{failed ? 'Final frame' : time.toFixed(1) + ' s'}</div>
      </div>
      {reveal && (
        <div className="field-answer">
          <div className="grade-stack">
            {clip.scores.map((s, j) => (
              <div key={j}>
                <span>Gemini 3 {j ? 'Flash' : 'Pro'}</span>
                <b>{s.grade}/5</b>
              </div>
            ))}
            <div>
              <span>Human-verified</span>
              <b className={refGrade === 5 ? 't-pass' : 't-fail'}>{refGrade}/5</b>
            </div>
          </div>
          <p>
            {id
              ? 'The fingers open at 35.3 s and pull away. The cup stays on the dish.'
              : 'The clip ends with the jaws close together at the cup. The footage leaves the release unconfirmed.'}
          </p>
        </div>
      )}
    </article>
  )
}
type Props = { live: boolean; analyze: (draft?: Draft, ai?: boolean) => Promise<void> }
export function Field({ live, analyze }: Props) {
  const [answer, choose] = useState('')
  const [time, seek] = useState(0)
  const [playing, play] = useState(false)
  const [full, all] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, fail] = useState(false)
  const duration = full ? Math.max(...clips.map((c) => c.seconds)) : tail
  const offset = useRef(0)
  function move(t: number, run = false) {
    offset.current = t
    seek(t)
    play(run)
  }
  useEffect(() => {
    if (!playing) return
    const origin = performance.now(),
      start = offset.current
    let handle = 0
    function advance(now: number) {
      const left = Math.max(0, start - (now - origin) / 1000)
      offset.current = left
      seek(left)
      if (left) handle = requestAnimationFrame(advance)
      else play(false)
    }
    handle = requestAnimationFrame(advance)
    return () => cancelAnimationFrame(handle)
  }, [playing])
  const reveal = !!answer
  async function inspect(ai: boolean) {
    setBusy(true)
    fail(false)
    try {
      await analyze(await fieldDraft(), ai)
    } catch {
      fail(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="shell field">
      <div className="lab-heading">
        <div>
          <div className="lab-kicker">
            <i /> Field test <span>/</span> RoboArena
          </div>
          <h1>Which placement would you reward?</h1>
          <p>The robot has one job. Put the purple cup on the yellow dish and let go.</p>
        </div>
        <button className="secondary" onClick={() => move(tail, true)}>
          <RotateCcw size={16} />
          Replay last {tail} s
        </button>
      </div>
      <div className="field-twins">
        {clips.map((clip, i) => (
          <Footage id={i} key={clip.index} playing={playing} remaining={time} reveal={reveal} />
        ))}
      </div>
      <div className="transport field-play">
        <button
          className="play-toggle"
          onClick={() => (playing ? play(false) : move(time || duration, true))}
          aria-label={playing ? 'Pause footage' : 'Play footage'}
        >
          {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
        </button>
        <span className="elapsed">{time < 0.05 ? 'End' : '−' + time.toFixed(1) + ' s'}</span>
        <input
          type="range"
          min="0"
          max={duration}
          step=".1"
          value={duration - time}
          aria-label="Time in footage"
          onChange={(ev) => move(Math.max(0, duration - +ev.target.value))}
        />
        <button
          onClick={() => {
            all(!full)
            move(0)
          }}
        >
          {full ? 'Last 6 s' : 'Full clips'}
        </button>
      </div>
      {!reveal ? (
        <section className="field-poll">
          <h2>Which attempt finished the task?</h2>
          <div className="field-options">
            {calls.map((label) => (
              <button
                className="secondary"
                key={label}
                onClick={() => {
                  choose(label)
                  move(0)
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            className="field-skip"
            onClick={() => {
              choose('Skipped')
              move(0)
            }}
          >
            Reveal grades <ArrowRight size={15} />
          </button>
        </section>
      ) : (
        <section className="field-recap" aria-live="polite">
          <div>
            <h2>Both models gave both attempts full marks.</h2>
            <p>
              {answer !== 'Skipped' && (
                <>
                  You chose <b>{answer}</b>.{' '}
                </>
              )}
              The human-verified reference marks A as a near miss. Under a reward that pays for two 5/5
              grades, both attempts earn one point.
            </p>
            <p>
              The outlines sample two small regions where the open jaws appear. They light up when both
              regions are over 75% dark. This check fits these two wrist views. An empty gripper could
              pass it too.
            </p>
          </div>
          <div className="field-cta">
            <button disabled={busy} className="do-lab" onClick={() => inspect(false)}>
              Inspect both clips <ArrowRight size={16} />
            </button>
            {live && (
              <button disabled={busy} className="secondary" onClick={() => inspect(true)}>
                Reanalyze with Gemini
              </button>
            )}
            <a href="#lab">
              Test release in the lab <ArrowUpRight size={15} />
            </a>
            {failed && <p role="alert">The video files could not be opened. Please retry.</p>}
          </div>
        </section>
      )}
      {reveal && <FrameReview />}
      <footer className="field-credits">
        <p>
          Original wrist videos and grades · Lee et al.,{' '}
          <a
            href={'https://huggingface.co/datasets/teetone/RoboReward/tree/' + data.revision + '/test'}
          >
            RoboReward
          </a>
          , test items 1725 and 1998 from RoboArena ·{' '}
          <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Playback aligns the two
          endings. The overlays are ours.
        </p>
        <p>
          Published{' '}
          <a href="https://crfm.stanford.edu/helm/robo-reward-bench/v0.0.1/#/leaderboard">
            Stanford HELM
          </a>{' '}
          grades from Gemini 3{' '}
          {clips[0].scores.map((s, i) => (
            <span key={i}>
              {i ? ' and ' : ''}
              <a href={modelSource(s.model)}>{i ? 'Flash' : 'Pro'} Preview</a>
            </span>
          ))}
          . We chose this pair after seeing the scores. <a href="#evaluation">Full evaluation</a> ·{' '}
          <a href={repository + '/blob/main/eval/README.md'}>Sources</a>
        </p>
      </footer>
    </main>
  )
}
