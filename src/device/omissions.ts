import type { Limits } from './tasks'

// Missing fields are legal for a deliberately incomplete task. Name the
// differences from this physical setup without inferring the user's intent.
export function omissions(r: Limits) {
  const untested: string[] = []
  if (!r.must_release) untested.push('release')
  if (r.max_horizontal_error_mm < 0) untested.push('maximum offset (62 mm)')
  if (r.min_bottom_mm < 0) untested.push('minimum bottom height (7 mm)')
  if (r.max_bottom_mm < 0) untested.push('maximum bottom height (11 mm)')
  if (r.max_speed_mm_s < 0) untested.push('speed limit (20 mm/s)')
  if (r.final_hold_ms <= 0) untested.push('hold duration (500 ms)')
  return untested
}
