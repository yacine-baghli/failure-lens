import{a as e,c as t,i as n,n as a,o,r,s,t as i}from"./worker-CsFChukE.js";const c=[`release`,`position`,`height`,`speed`],l=3**c.length,u=r.length*12,d=[o.slice(0,1),o.slice(1,2),o.slice(2,4),o.slice(4)];function f(e){if(!Number.isInteger(e)||e<0||e>=l)throw Error(`Invalid set of tests.`);return c.map((t,n)=>Math.floor(e/3**n)%3)}function p(e,t){return t?t===2?d[e]:d[e].map(e=>({...e,scope:`last`,seconds:0})):[]}function m(e,n){let o=0;for(let n=0;n<4;n++)t(e.samples,p(n,1)).success&&(o|=1<<n),t(e.samples,p(n,2)).success&&(o|=1<<n+4);return{command:e.command,seed:e.seed,shortfall:n,distanceReward:a(e),physical:e.result,passed:o}}const h=e=>e.physical===`placed`,g=(e,t)=>t.distanceReward-e.distanceReward;function _(e,t,a){let o=f(a).flatMap((e,t)=>p(t,e)),r=o.some(e=>e.scope===`tail`)?n*120+1:1,i=[`t`,`xy_distance_to_tray_m`,...new Set(o.map(e=>e.signal))];if(t.rows.length!==u*2)throw Error(`Missing trials.`);let c=t.rows.map(t=>{let n=e.simulate(t.command,40,t.seed,!1,t.shortfall/1e3);if(n.result!==t.physical)throw Error(`The physical replay did not match the original.`);let a=n.samples.slice(-r).map(e=>i.map(t=>e[t]));return JSON.stringify([t.shortfall,t.seed,t.command,Number(n.result===`placed`),a])});return function(e){return s([...e,{signal:`xy_distance_to_tray_m`,op:`>=`,value:0,scope:`last`,seconds:0}])+`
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
# Failure Lens, reward plan ${a}. Run with python3 check_trials.py
# MuJoCo at 240 Hz supplies contact, footprint and speed labels. The reward
# sees 120 Hz telemetry. A null open command means the jaws stay closed.
# Each row is [reach shortfall in mm, seed, open command in ms, label, samples].
# Preserve the final ${r} reading(s) needed by this rule. Re-export for other sensors.
def test_reward():
    import json
    columns = ${JSON.stringify(i)}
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
`}let v;const y=e=>self.postMessage(e);function b(t,n){if(n===`repair`)v=function(t,n){let a=[];function o(e,n,a,o=!1){return t.simulate(e,40,n,o,a/1e3)}for(let t of[0,115])for(let s of r){for(let n=0;n<12;n++)a.push(m(o(s,e+n,t),t));n?.(a.length,u*2)}let s={},c=a.filter(h).length,d=1/0,p=0;return{rows:a,states:Array.from({length:l},(e,t)=>{let n=f(t),{outcome:l,worst:u}=function(e,t){let n=/* @__PURE__ */ new Map,a=e.filter(e=>function(e,t){return e.every((e,n)=>!e||t&1<<n+4*(e-1))}(t,e.passed));for(let e of a)e.shortfall||n.set(e.command,(n.get(e.command)??0)+e.distanceReward);let o=i(r.map(e=>({command:e,xy:0,patch:(n.get(e)??0)/12})),`patch`),s=a.filter(e=>!h(e)&&e.distanceReward>=.8),c=a.filter(e=>h(e)&&e.distanceReward>=.8).length,l=s.filter(e=>!e.shortfall),u=[...l.length?l:s].sort((e,t)=>Number(t.command===o)-Number(e.command===o)||g(e,t))[0];return{outcome:{command:o,paid:l.length,edge:s.length-l.length,kept:c,witness:u?(e=>[e.shortfall,e.seed,e.command??`shut`].join(`-`))(u):null},worst:u}}(a,n),m=l.witness;if(m&&u&&!s[m]){let e=a.filter(e=>h(e)&&!e.shortfall&&e.seed===u.seed).sort(g)[0];if(!e)throw Error(`No matched success in this training set.`);s[m]=[u,e].map(e=>o(e.command,e.seed,e.shortfall,!0))}return!m&&l.kept===c&&(d=Math.min(d,n.filter(Boolean).length),p++),l}),pairs:s,placements:c,minimum:d,solutions:p}}(t,(e,t)=>y({kind:`progress`,done:e,total:t})),y({kind:`ready`,board:v});else if(`suite`in n)try{if(!v)throw Error(`No trials available.`);y({kind:`suite`,code:n.suite,source:_(t,v,n.suite)})}catch{y({kind:`export-error`})}else{let e=v?.rows[n.row];if(!e)throw Error(`No trial selected`);let a=t.simulate(e.command,40,e.seed,!0,e.shortfall/1e3);y({kind:`detail`,trial:a,row:n.row})}}export{b as serveRepair};