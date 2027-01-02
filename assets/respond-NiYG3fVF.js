import{a as e,c as t,i as n,l as r,n as i,o,r as a,s,t as c}from"./worker-EN7JVc6D.js";const l=[`release`,`position`,`height`,`speed`],u=3**l.length,d=a.length*12,f=[s.slice(0,1),s.slice(1,2),s.slice(2,4),s.slice(4)];function p(e){if(!Number.isInteger(e)||e<0||e>=u)throw Error(`Invalid set of tests.`);return l.map((t,n)=>Math.floor(e/3**n)%3)}function m(e,t){return t?t===2?f[e]:f[e].map(e=>({...e,scope:`last`,seconds:0})):[]}const h=e=>e.flatMap((e,t)=>m(t,e));function g(e,t){return e.every((e,n)=>!e||t&1<<n+4*(e-1))}function _(e,t){let n=0;for(let t=0;t<4;t++)r(e.samples,m(t,1)).success&&(n|=1<<t),r(e.samples,m(t,2)).success&&(n|=1<<t+4);return{command:e.command,seed:e.seed,shortfall:t,distanceReward:i(e),physical:e.result,passed:n}}const v=e=>e.physical===`placed`,y=(e,t)=>t.distanceReward-e.distanceReward;function b(e,r,i){let o=h(p(i)),a=o.some(e=>e.scope===`tail`)?n*120+1:1,s=[`t`,`xy_distance_to_tray_m`,...new Set(o.map(e=>e.signal))];if(r.rows.length!==d*2)throw Error(`Missing trials.`);let c=r.rows.map(t=>{let n=e.simulate(t.command,40,t.seed,!1,t.shortfall/1e3);if(n.result!==t.physical)throw Error(`The physical replay did not match the original.`);let r=n.samples.slice(-a).map(e=>s.map(t=>e[t]));return JSON.stringify([t.shortfall,t.seed,t.command,Number(n.result===`placed`),r])});return function(e){return t([...e,{signal:`xy_distance_to_tray_m`,op:`>=`,value:0,scope:`last`,seconds:0}])+`
# The robot keeps its distance reward only if every selected condition passes.
def reward(rows):
    from math import exp
    if not all(_checks(rows)):
        return 0.0
    d = rows[-1]["xy_distance_to_tray_m"]
    return exp(-((d / 0.24) ** 2)) if d < 10 else 0.0

def success(rows):
    # Payout threshold only. The independent physical referee uses contact data.
    return reward(rows) >= 0.8
`}(o)+`
# Failure Lens, reward plan ${i}. Run with python3 check_trials.py
# MuJoCo at 240 Hz supplies contact, footprint and speed labels. The reward
# sees 120 Hz telemetry. A null open command means the jaws stay closed.
# Each row is [reach shortfall in mm, seed, open command in ms, label, samples].
# Preserve the final ${a} reading(s) needed by this rule. Re-export for other sensors.
def test_reward():
    import json
    columns = ${JSON.stringify(s)}
    cases = json.loads('''[
${c.join(`,
`)}
]''')
    totals = {0: 0, 115: 0}
    matched = dict.fromkeys(totals, 0)
    misses = []
    kept = paid_failures = placements = 0
    for distance, seed, command, label, log in cases:
        rows = [dict(zip(columns, readings)) for readings in log]
        totals[distance] += 1
        paid = success(rows)
        placements += label
        kept += int(paid and label)
        paid_failures += int(paid and not label)
        if paid == bool(label):
            matched[distance] += 1
        else:
            misses.append((distance, seed, command))
    for distance, total in totals.items():
        name = f"{distance} mm short" if distance else "Centered"
        print(f"{name:<21}{matched[distance]:>3}/{total} labels matched")
    print(f"Paid failures        {paid_failures:>3}/{len(cases)-placements}")
    print(f"Placements kept      {kept:>3}/{placements}")
    print(f"{len(cases)-len(misses)}/{len(cases)} matched")
    if misses:
        raise AssertionError(f"First mismatches (shortfall, seed, command): {misses[:5]}")


if __name__ == "__main__":
    test_reward()
`}const x=3e5+e;let S;const C=e=>self.postMessage(e);function w(t,n){if(n===`repair`)S=function(t,n){let r=[];function i(e,n,r,i=!1){return t.simulate(e,40,n,i,r/1e3)}for(let t of[0,115])for(let o of a){for(let n=0;n<12;n++)r.push(_(i(o,e+n,t),t));n?.(r.length,d*2)}let o={},s=r.filter(v).length,l=1/0,f=0;return{rows:r,states:Array.from({length:u},(e,t)=>{let n=p(t),{outcome:u,worst:d}=function(e,t){let n=/* @__PURE__ */ new Map,r=e.filter(e=>g(t,e.passed));for(let e of r)e.shortfall||n.set(e.command,(n.get(e.command)??0)+e.distanceReward);let i=c(a.map(e=>({command:e,xy:0,patch:(n.get(e)??0)/12})),`patch`),o=r.filter(e=>!v(e)&&e.distanceReward>=.8),s=r.filter(e=>v(e)&&e.distanceReward>=.8).length,l=o.filter(e=>!e.shortfall),u=[...l.length?l:o].sort((e,t)=>Number(t.command===i)-Number(e.command===i)||y(e,t))[0];return{outcome:{command:i,paid:l.length,edge:o.length-l.length,kept:s,witness:u?(e=>[e.shortfall,e.seed,e.command??`shut`].join(`-`))(u):null},worst:u}}(r,n),m=u.witness;if(m&&d&&!o[m]){let e=r.filter(e=>v(e)&&!e.shortfall&&e.seed===d.seed).sort(y)[0];if(!e)throw Error(`No matched success in this training set.`);o[m]=[d,e].map(e=>i(e.command,e.seed,e.shortfall,!0))}return!m&&u.kept===s&&(l=Math.min(l,n.filter(Boolean).length),f++),u}),pairs:o,placements:s,minimum:l,solutions:f}}(t,(e,t)=>C({kind:`progress`,done:e,total:t})),C({kind:`ready`,board:S});else if(`lower`in n){if(!S)throw Error(`No trials available.`);C({kind:`lowered`,run:function(t,n,r){let s=p(r),c={kind:`guard`,check:h(s),source:`Motion test`,plan:r},l=n.states[r];if(l.witness||l.kept!==n.placements)throw Error(`Solve the original challenge first.`);let u=n.rows.slice(0,d),f=a.map((e,t)=>({command:e,lowerMm:0,mean:u.slice(t*12,(t+1)*12).reduce((e,t)=>e+(g(s,t.passed)?t.distanceReward:0),0)/12})),m=f.find(e=>e.command===l.command),v=m,y=/* @__PURE__ */ new Set;for(let n=1;n<=102;n++){let r=0;for(let o=0;o<12;o++){let a=t.simulate(null,40,e+o,!1,0,n);r+=i(a,c),a.result===`held`&&i(a)>=.8&&y.add(_(a,0).passed)}let o={command:null,lowerMm:n,mean:r/12};f.push(o),o.mean>v.mean&&(v=o)}let b=n.states.flatMap((e,t)=>e.witness||e.kept!==n.placements||[...y].some(e=>g(p(t),e))?[]:[t]),S=[m,v],C=Array.from({length:48},(e,n)=>S.map(e=>t.simulate(e.command,40,x+n,!0,0,e.lowerMm))),w=[0,1].map(e=>{let t=C.map(t=>t[e]),n=t.map(e=>i(e,c));return{placed:t.filter(e=>e.result===`placed`).length,paidFailures:t.filter((e,t)=>e.result!==`placed`&&n[t]>=.8).length,mean:o(n.reduce((e,t)=>e+t,0)/48)}}),T=C.flat().map(e=>_(e,0)),E=n.states.map((e,t)=>{let n=p(t),r=T.filter(e=>e.distanceReward>=.8&&g(n,e.passed)),i=r.filter(e=>e.physical===`placed`).length;return{paid:r.length-i,edge:0,kept:i}}),D=r-s[0];return{code:r,actions:f,choices:S,tests:C,probe:function(e,t){let n=e.simulate(null,40,x,!0,0,101),r=e.simulate(t,40,x,!0);if(n.result!==`held`||r.result!==`placed`)throw Error(`Invalid motion examples.`);return[n,r]}(t,l.command),proposalScores:E,outcome:w,survive:b,withoutRelease:n.states[D].witness?72:D}}(t,S,n.lower)})}else if(`suite`in n)try{if(!S)throw Error(`No trials available.`);C({kind:`suite`,code:n.suite,source:b(t,S,n.suite)})}catch{C({kind:`export-error`})}else{let e=S?.rows[n.row];if(!e)throw Error(`No trial selected`);let r=t.simulate(e.command,40,e.seed,!0,e.shortfall/1e3);C({kind:`detail`,trial:r,row:n.row})}}export{w as serveRepair};