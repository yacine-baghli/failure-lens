/** Portable input format. Seconds are relative to the start of each rollout. */
export type Sample = { t: number; reward?: number; [key: string]: number | null | undefined }
export type Rollout = {
  name: string
  duration: number
  samples: Sample[]
  video?: string
  success?: boolean
}
export type Batch = {
  task: string
  criterion?: string
  rewardFn?: string
  threshold: number
  signals: Record<string, string>
  episodes: Rollout[]
}
export type Example = Batch & {
  id: string
  title: string
  kind: string
  posterTime: number
  criterion: string
}

export type Point = { t: number; progress: number; values: number[] }
export type Incident = {
  start: number
  end: number
  title: string
  evidence: string
  cause: string
  recovered: boolean
}
export type Reading = {
  id: number
  outcome: string
  probability: number | null
  /** Local monitors can observe recovery even when an earlier breach invalidated the task. */
  measuredSuccess?: boolean
  trace: Point[]
  events: Incident[]
}
export type Observation = {
  task: string
  criterion: string
  metrics: { key: string; definition: string }[]
  readings: Reading[]
}
export type Review = { id: number; outcome: string; probability: number }
export type Judgement = {
  observation: Observation
  reviews: Review[]
}
/** Absent means use the first decision. Null means a person deferred.
 * These local choices never enter a model request. */
export type ReviewLabels = Partial<Record<number, boolean | null>>

export type Rule = {
  signal: string
  op: '>=' | '<=' | '==' | '>' | '<'
  value: number
  scope: 'last' | 'tail' | 'always' | 'ever'
  seconds: number
}
export type Check = Rule[]
export type Issue = Incident & { id: string; episode: number }
export type Lesson = {
  title: string
  variation: string
  parameter: string
  levels: string[]
  rationale: string
  check: Check
}
export type Cluster = {
  label: string
  description: string
  events: string[]
  lesson: Lesson
}
export type Proposal = {
  clusters: Cluster[]
  next: Lesson[]
  audit: { cause: string; correction: string; caution: string; check: Check }
}
export type Usage = { input: number; output: number; calls: number }
export type Report = Judgement &
  Proposal & {
    model: string | null
    generatedAt: string
    usage: Usage
    elapsedMs: number
    version: string
  }
export type Media = { mimeType: 'video/mp4' | 'video/webm' | 'video/quicktime'; data: string }
export type Inputs = { batch: Batch; media: (Media | null)[] }
export type StreamMessage =
  | { type: 'progress'; step: number; detail: string }
  | { type: 'observations'; observation: Observation }
  | { type: 'result'; report: Report }
  | { type: 'error'; message: string; retryAfter?: number }
