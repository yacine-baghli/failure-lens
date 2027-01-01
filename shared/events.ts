import type { Issue } from './types.js'

/** An end time denotes the first recovered observation. An unresolved event
 * still includes the last frame. Give an explicitly selected incident priority. */
export function failureAt(events: Issue[], time: number, preferred?: string) {
  const active = (event: Issue) =>
    event.start <= time + 0.00001 && (event.recovered ? time < event.end : event.end >= time - 0.00001)
  return (
    (preferred && events.find((event) => event.id === preferred && active(event))) ||
    events.find(active)
  )
}

/** Dense logs can have thousands of overlapping breaks. Keep the exact
 * events for navigation, but shade their union once at the plot resolution. */
export function eventBands(events: Issue[], secondsPerPixel: number) {
  const bands: { start: number; end: number }[] = []
  for (const event of [...events].sort((a, b) => a.start - b.start)) {
    const previous = bands.at(-1)
    if (previous && event.start <= previous.end + secondsPerPixel)
      previous.end = Math.max(previous.end, event.end)
    else bands.push({ start: event.start, end: event.end })
  }
  return bands
}
