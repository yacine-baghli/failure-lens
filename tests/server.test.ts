import {test} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {readFileSync} from 'node:fs'
import {createApp} from '../server/app.js'
import {reserve} from '../server/quota.js'
import {example,readInputs,videoInfo} from '../server/input.js'
import {AnalysisError,safeError} from '../server/gemini.js'
import {InputError} from '../shared/input.js'
import {blindInput} from '../server/observe.js'

test('the server reads real clip duration and aligns video sidecars in manifest order',async()=>{
  const data=readFileSync('public/examples/place/1.mp4').toString('base64')
  const file={name:'robot.mp4',mimeType:'video/mp4' as const,data}
  assert.deepEqual(await videoInfo(file),{name:'robot.mp4',duration:6})
  const inputs=await readInputs({files:[file],batch:{task:'Release the object.'}})
  assert.equal(inputs.batch.episodes[0].duration,6)
  const parts=blindInput(inputs)
  assert.equal(parts[2].inlineData?.mimeType,'video/mp4')
  assert.equal(parts[2].videoMetadata?.fps,4)
  assert.equal(parts[2].mediaProcessing,'STATIC')
  assert.deepEqual(parts[2].videoMetadata?.contentLayers,['FRAMES'])
  assert.ok(!JSON.stringify(parts).includes(file.name))
  const full=await example('place','public')
  assert.equal(full.media.length,6)
  assert.equal(full.media[0]?.data,data)
  await assert.rejects(readInputs({files:[{...file,data:Buffer.from('a text file as a video').toString('base64')}]}),InputError)
  await assert.rejects(readInputs({files:[{...file,mimeType:'text/plain'}]}),InputError)
  await assert.rejects(example('invalid','public'),InputError)
})

test('the unconfigured service advertises local checks and gives safe JSON responses',async()=>{
  const previous=process.env.GEMINI_API_KEY
  delete process.env.GEMINI_API_KEY
  const app=await createApp()
  if(previous)process.env.GEMINI_API_KEY=previous
  const server=app.listen(0,'127.0.0.1')
  await once(server,'listening')
  try{
    const address=server.address()
    assert.ok(address&&typeof address==='object')
    const url='http://127.0.0.1:'+address.port
    const health=await fetch(url+'/api/health')
    assert.equal(health.status,200)
    assert.equal(health.headers.get('cache-control'),'no-store')
    assert.match(health.headers.get('content-security-policy')!,/object-src 'none'/)
    assert.equal((await health.json()).live,false)
    const unavailable=await fetch(url+'/api/analyze',{method:'POST'})
    assert.equal(unavailable.status,503)
    assert.match((await unavailable.json()).message,/not configured/)
    const missing=await fetch(url+'/api/not-an-operation')
    assert.equal(missing.status,404)
    assert.equal((await missing.json()).message,'Unknown operation.')
    for(let i=0;i<5;i++)await (await fetch(url+'/api/analyze',{method:'POST'})).text()
    const limit=await fetch(url+'/api/analyze',{method:'POST'})
    assert.equal(limit.status,429)
    assert.ok(limit.headers.get('retry-after'))
  }finally{
    server.close()
    server.closeAllConnections()
    await once(server,'close')
  }
})

test('daily quotas reset in UTC and total reservations survive the rollover',()=>{
  const caps={daily:2,total:3}
  const a=reserve({day:'',today:0,total:0},'2027-01-01',caps)
  const b=reserve(a,'2027-01-01',caps)
  assert.throws(()=>reserve(b,'2027-01-01',caps),AnalysisError)
  const c=reserve(b,'2027-01-02',caps)
  assert.deepEqual(c,{day:'2027-01-02',today:1,total:3})
  assert.throws(()=>reserve(c,'2027-01-03',caps),AnalysisError)
  assert.throws(()=>reserve({...b,total:NaN},'2027-01-01',caps))
})

test('upstream errors provide recovery advice without returning server details',()=>{
  for(const status of [400,401,403,404,429,500,503,504]){
    const error=safeError({status,message:'private server diagnostic'})
    assert.doesNotMatch(error.message,/private server diagnostic/)
    assert.ok(error.code>=400)
    if(status===429)assert.equal(error.retryAfter,60)
  }
  assert.equal(safeError(new SyntaxError()).code,502)
})
