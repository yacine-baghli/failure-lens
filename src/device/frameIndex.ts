import { BlobSource, EncodedPacketSink, Input, MP4, WEBM, QTFF } from 'mediabunny'

/** Read only packet metadata. Presentation order can differ from decode order,
 * and a recording can use variable frame durations. */
export async function frameIndex(clip: Blob, signal: AbortSignal) {
  const src = new Input({ source: new BlobSource(clip), formats: [MP4, WEBM, QTFF] })
  try {
    const track = await src.getPrimaryVideoTrack()
    if (!track) return []
    const sink = new EncodedPacketSink(track)
    const times = new Set<number>()
    let total = 0
    for await (const packet of sink.packets(undefined, undefined, { metadataOnly: true })) {
      if (++total > 18000 || signal.aborted) return []
      if (Number.isFinite(packet.timestamp) && packet.timestamp >= 0) times.add(packet.timestamp)
    }
    return [...times].sort((a, b) => a - b)
  } finally {
    src.dispose()
  }
}
