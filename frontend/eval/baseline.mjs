/**
 * The same messages and the same free model, asked directly: no built-in reader
 * and no rules. For comparison with accuracy.eval.ts. Run from this folder's parent:
 *   node --env-file=.env.local eval/baseline.mjs result.json        (24 messages)
 *   EVAL_SET=fresh node --env-file=.env.local eval/baseline.mjs result.json
 */
import {writeFileSync} from 'node:fs'; 
const {CASES}=await import(process.env.EVAL_SET==='fresh'?'./fresh.ts':'./cases.ts');
const HIGH=["deliverable","pages","features","deadline","content_owner","definition_of_done"], NAMES={deliverable:'what is being made',pages:'pages or parts',features:'features',deadline:'deadline',content_owner:'who supplies text and photos',definition_of_done:'what counts as finished',goal_audience:'goal and audience',look_and_feel:'look and feel',budget:'budget',hosting_accounts:'domain, hosting and accounts',approver:'who approves',post_launch_support:'support after launch'};
const T=Object.keys(NAMES), sys=`You help a freelancer turn a client's message into a project brief. For every topic, decide its status from the message:
- "confirmed": the client stated it plainly and firmly
- "unclear": mentioned, but vague, tentative, a question, a comparison, or with two different answers
- "missing": not mentioned
- "ruled_out": the client does not want it
Never guess. Give the client's exact words as the quote, or "" when missing.
Reply with JSON only: {"topics":{"<id>":{"status":"...","quote":"..."}}} with every topic id.
Topics:
${T.map(t=>t+': '+NAMES[t]).join('\n')}`;
const base=process.env.AI_BASE_URL.replace(/\/+$/,''); const S={topics:0,right:0,confirmed:0,wrong:0,stated:0,noticed:0,gaps:0,found:0,quotes:0,real:0}; let answered=0; const secs=[],bad=[];
const norm=s=>s.toLowerCase().replace(/[’‘]/g,"'").replace(/[“”]/g,'"').replace(/\s+/g,' ').trim();
for(const c of CASES){ let j=null; const t0=Date.now(); for(let k=0;k<14&&!j;k++){ try{ const r=await fetch(base+'/chat/completions',{method:'POST',signal:AbortSignal.timeout(25000),headers:{'Content-Type':'application/json',Authorization:'Bearer '+process.env.AI_API_KEY},body:JSON.stringify({model:'glm-4.6v-flash',messages:[{role:'system',content:sys},{role:'user',content:c.text}],temperature:0.1,max_tokens:1500,thinking:{type:'disabled'}})}); if(r.ok){const x=(await r.json()).choices[0].message.content; j=JSON.parse(x.slice(x.indexOf('{'),x.lastIndexOf('}')+1)).topics;} }catch{} if(!j) await new Promise(d=>setTimeout(d,2500)); }
 if(!j){console.log(c.id,'no answer');continue} answered++; secs.push((Date.now()-t0)/1000);
 for(const id of T){ const got=j[id]?.status??'missing', want=(c.expect[id]??'missing').split('|'); S.topics++; if(want.includes(got))S.right++; if(got==='confirmed'){S.confirmed++; if(!want.includes('confirmed')){S.wrong++;bad.push(c.id+': '+id+' "'+(j[id].quote||'').slice(0,50)+'"')}} const open=want.every(w=>w==='missing'||w==='unclear'); if(HIGH.includes(id)&&open){S.gaps++; if(got==='missing'||got==='unclear')S.found++} if(!want.includes('missing')){S.stated++; if(got!=='missing')S.noticed++} const q=(j[id]?.quote??'').trim(); if(q){S.quotes++; if(norm(c.text).includes(norm(q)))S.real++}}}
const p=(a,b)=>`${a} of ${b} (${(100*a/Math.max(1,b)).toFixed(1)}%)`; const out={answered,right:p(S.right,S.topics),wronglyConfirmed:p(S.wrong,S.confirmed),noticed:p(S.noticed,S.stated),gaps:p(S.found,S.gaps),quotesReal:p(S.real,S.quotes),bad}; writeFileSync(process.argv[2],JSON.stringify(out,null,1)); console.log(JSON.stringify(out,null,1));
