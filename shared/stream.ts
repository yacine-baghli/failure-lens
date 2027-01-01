import type { Report,StreamMessage } from './types.js'

/** Read NDJSON incrementally. A UTF-8 code point or record can span chunks. */
export async function readAnalysisStream(body:ReadableStream<Uint8Array>, onMessage:(message:StreamMessage)=>void) {
  const reader=body.getReader()
  const decoder=new TextDecoder()
  const incomplete='The report was incomplete. Your previous analysis is still available. Please retry.'
  let buffer=''
  try{
    while(true){
      const {done,value}=await reader.read()
      buffer+=decoder.decode(value,{stream:!done})
      const lines=buffer.split('\n')
      buffer=done?'':lines.pop()??''
      for(const line of lines){
        if(!line.trim())continue
        let msg:StreamMessage
        try{msg=JSON.parse(line)}catch{throw Error(incomplete)}
        if(!msg||typeof msg!=='object')throw Error(incomplete)
        switch(msg.type){
          case 'error':throw Error(msg.message||incomplete)
          case 'result':
            if(!completeReport(msg.report))throw Error(incomplete)
            return msg.report
          case 'observations':
            if(!validReadings(msg.observation?.readings))throw Error(incomplete)
            break
          case 'progress':
            if(typeof msg.detail!=='string'||!Number.isInteger(msg.step))throw Error(incomplete)
            break
          default:throw Error(incomplete)
        }
        onMessage(msg)
      }
      if(done)throw Error(incomplete)
    }
  }finally{
    await reader.cancel().catch(()=>{})
    reader.releaseLock()
  }
}

function validReadings(readings:Report['observation']['readings']){
  return Array.isArray(readings)&&readings.length>0&&readings.every((r,i)=>
    r?.id===i&&Array.isArray(r.events)&&r.events.every(e=>typeof e?.title==='string')&&
    Array.isArray(r.trace)&&r.trace.length>=2&&r.trace.every(t=>Number.isFinite(t?.t)&&Array.isArray(t.values))
  )
}

/** An interrupted or stale public cache should fall back to the simulator.
 * The server applies full schema, time, channel and group validation. */
export function completeReport(value:Report|undefined,episodes?:number):value is Report{
  const count=value?.observation?.readings?.length
  return !!value&&typeof value.model==='string'&&!!value.model&&value.usage?.calls===3&&
    validReadings(value.observation?.readings)&&Array.isArray(value.observation.metrics)&&
    (episodes===undefined||count===episodes)&&Array.isArray(value.reviews)&&value.reviews.length===count&&
    value.reviews.every((r,i)=>r?.id===i&&Number.isFinite(r.probability))&&
    Array.isArray(value.clusters)&&value.clusters.every(c=>Array.isArray(c?.events)&&Array.isArray(c?.lesson?.check))&&
    Array.isArray(value.next)&&value.next.every(l=>Array.isArray(l?.check))&&
    Array.isArray(value.audit?.check)&&value.audit.check.length>0
}
