import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
const OWNER='HampusSE';
export const brands=[
 {id:'goteborgspaketet',label:'Göteborgspaketet',tool:'Blender',short:'Göteborg i 3D',copy:['Göteborg i 3D, från treans spårvagn till','Feskekôrka och Palmhuset.']},
 {id:'seeberg-terminal-desktop',label:'Seeberg Terminal',tool:'Windows',short:'Spela upp en börsdag',copy:['Spela upp samma börsdag med och utan','courtage och jämför affärerna.']},
 {id:'avanza-mcp',label:'Avanza MCP',short:'Prova med ett demokonto',copy:['Låt din AI-assistent hämta kurser och räkna på','dina innehav. Prova med ett demokonto.']}
];
const b='https://api.github.com';
const iso=/^\d{4}-\d\d-\d\d$/;
const slug=/^[a-zA-Z0-9._-]{1,100}$/;
const clean=v=>v.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim();
const dayMs=86400000;
export function validate(data) {
 const {days,total}=data;
 // GitHub can pad the start of the annual range back to the start of its week.
 assert(Array.isArray(days)&&days.length>=365&&days.length<=367+6,'Unexpected calendar length: '+days?.length);
 assert(Number.isSafeInteger(total)&&total>=0);
 days.forEach(({date,count},i)=>{
   assert(iso.test(date)&&new Date(date).toISOString().slice(0,10)===date,'Invalid day');
   if(i)assert.equal(Date.parse(date)-Date.parse(days[i-1].date),dayMs,'Calendar gap or duplicate');
   assert(Number.isSafeInteger(count)&&count>=0&&count<1000000,'Invalid activity count');
 });
 assert.equal(days.reduce((n,d)=>n+d.count,0),total,'Public total does not match the daily counts');
 return validateProjects(data);
}
export function validateProjects(data) {
 const {projects,more}=data;
 assert(Array.isArray(projects)&&Array.isArray(more)&&projects.length<=4);
 const rows=projects.concat(more);
 assert.equal(rows.length+data.excluded,data.found,'Public repository count mismatch');
 assert.equal(new Set(rows.map(r=>r.repoId)).size,rows.length);
 assert.equal(new Set(rows.map(r=>r.id.toLowerCase())).size,rows.length);
 for(const p of rows)assert(slug.test(p.id)&&!['.','..'].includes(p.id)&&Number.isSafeInteger(p.repoId)&&p.repoId>0);
 for(const p of projects) {
  assert(iso.test(p.created)&&Number.isFinite(Date.parse(p.created)));
  assert(p.version===null || typeof p.version==='string'&&p.version.length<=40);
  assert(p.language===null || typeof p.language==='string'&&p.language.length<=80);
  assert(typeof p.description==='string'&&p.description.length<=180);
 }
 return data;
}
export function parsePublicCalendar(body){
 const tips=new Map([...body.matchAll(/<tool-tip\b[^>]*\bfor="(contribution-day-component-[\d-]+)"[^>]*>\s*(No|[\d,]+) contributions? on /g)].map(([,id,x])=>[id,x==='No'?0:Number(x.replaceAll(',',''))]));
 const days=[...body.matchAll(/<td\b[^>]*\bdata-date="([\d-]+)"[^>]*>/g)].map(([attr,date])=>{
   const id=attr.match(/\bid="([^"]+)"/)?.[1];
   assert(tips.has(id),'Calendar format changed');
   return {date,count:tips.get(id)};
 }).sort((a,b)=>a.date.localeCompare(b.date));
 const total=Number(body.match(/([\d,]+)\s+contributions?\s+in the last year/i)?.[1]?.replaceAll(',',''));
 return {days,total};
}
export function parseGraph(response){
 const cal=response?.data?.user?.contributionsCollection?.contributionCalendar;
 assert(cal && !response.errors, 'Calendar API unavailable');
 return {total:cal.totalContributions,days:cal.weeks.flatMap(w=>w.contributionDays.map(d=>({date:d.date,count:d.contributionCount})))};
}
export function summarize(data){
 validate(data);
 const {days}=data;
 // Use 52 complete 7-day buckets ending on the last reported calendar day.
 const range=days.slice(-364);
 const weeks=Array.from({length:52},(_,i)=>{
   const part=range.slice(7*i,7*i+7);
   return {start:part[0].date,end:part.at(-1).date,count:part.reduce((v,d)=>v+d.count,0)};
 });
 const total=weeks.reduce((a,w)=>a+w.count,0);
 assert.equal(total,range.reduce((a,d)=>a+d.count,0));
 return {weeks,total,active:range.filter(d=>d.count>0).length,peak:Math.max(...weeks.map(w=>w.count)),start:range[0].date,end:range.at(-1).date};
}
async function request(url,token,query,raw=false,allowedStatus){
 const headers={'User-Agent':'HampusSE-public-profile',Accept:raw?'text/html':'application/vnd.github+json'};
 if(token && url.startsWith(b+'/'))headers.Authorization='Bearer '+token;
 if(query)headers['Content-Type']='application/json';
 for(let i=0;i<3;i++){
   let response;
   try{response=await fetch(url,{headers,method:query?'POST':'GET',body:query&&JSON.stringify({query}),redirect:'error',signal:AbortSignal.timeout(12000)})}
   catch(e){if(i===2)throw e;await delay(1000*(i+1));continue}
   if(response.status===allowedStatus)return null;
   if(response.ok)return raw?response.text():response.json();
   if(i===2||![429,500,502,503,504].includes(response.status))throw Error('GitHub returned '+response.status+' for '+url);
   await delay(1200*(i+1));
 }
}
async function calendar(token){
 if(token){
   const response=await request(b+'/graphql',token,'query { user(login:"HampusSE") { contributionsCollection { contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } } } } }');
   return parseGraph(response);
 }
 return parsePublicCalendar(await request('https://github.com/users/'+OWNER+'/contributions',null,null,true));
}
export function pickPublic(repos) {
 const all=new Set();
 const unique=new Set();
 for(const r of repos){
   assert(Number.isSafeInteger(r.id)&&r.id>0&&!all.has(r.id),'Missing or duplicate numeric GitHub ID');
   all.add(r.id);
   assert(typeof r.name==='string' && !unique.has(r.name.toLowerCase()),'Missing or duplicate slug');
   unique.add(r.name.toLowerCase());
   assert(Array.isArray(r.topics)&&typeof r.fork==='boolean'&&typeof r.archived==='boolean'&&typeof r.disabled==='boolean','Partial repository metadata');
 }
 const eligible=repos.filter(r=>
   r.visibility==='public' && r.private===false && !r.fork && !r.archived && !r.disabled &&
   r.owner?.login===OWNER && r.full_name===OWNER+'/'+r.name &&
   ![OWNER.toLowerCase(),'.github'].includes(r.name.toLowerCase()) && !r.topics.includes('profile-hide') &&
   (r.size>0 || r.hasCommits===true)
 );
 for(const r of eligible){
   assert(slug.test(r.name)&&!['.','..'].includes(r.name)&&Number.isFinite(Date.parse(r.created_at)),'Invalid public project');
 }
 return eligible.sort((p,q)=>Date.parse(q.created_at)-Date.parse(p.created_at)||q.id-p.id);
}

export async function discover(api,featured){
 const all=[];
 for(let page=1;page<=150;page++){
   const items=await api('/users/'+OWNER+'/repos?type=owner&sort=created&direction=desc&per_page=100&page='+page);
   assert(Array.isArray(items)&&items.length<=100,'Failed to list projects');
   all.push(...items);
   if(items.length<100)break;
   assert(page<150,'Incomplete repository list');
 }
 assert(all.some(r=>r.full_name===OWNER+'/'+OWNER&&r.private===false),'Profile absent from public list');
 // A tiny new repository can have a rounded size of zero. Check for a first commit.
 for(const r of all.filter(r=>r.size===0&&r.visibility==='public'&&r.private===false&&!r.fork&&!r.archived&&!r.disabled&&r.owner?.login===OWNER&&!r.topics?.includes('profile-hide'))){
    assert(slug.test(r.name)&&!['.','..'].includes(r.name));
    const commits=await api('/repos/'+OWNER+'/'+r.name+'/commits?per_page=1',409);
    if(commits===null)continue;
    assert(Array.isArray(commits),'Invalid commit response');
    r.hasCommits=commits.length>0;
 }
 const eligible=pickPublic(all);
 // Only selected public projects, in portfolio order. Never backfill hidden cards.
 const list=featured?featured.map(({id})=>eligible.find(r=>r.name===id)).filter(Boolean):eligible;
 const projects=await Promise.all(list.slice(0,4).map(async r=>{
   const url='/repos/'+OWNER+'/'+r.name;
   const release=await api(url+'/releases/latest',404);
   let version=null;
   if(release!==null){
     assert(release.draft===false&&release.prerelease===false&&typeof release.tag_name==='string','Invalid latest release');
     version=clean(release.tag_name).slice(0,40)||null;
   } else {
     const check=await api(url);
     assert(check.id===r.id&&check.visibility==='public'&&!check.private,'Project not found after release check');
   }
   return {id:r.name,repoId:r.id,created:r.created_at.slice(0,10),version,language:clean(r.language||'')||null,description:clean(r.description||'').slice(0,180)};
 }));
 return {projects,more:list.slice(4).map(r=>({id:r.name,repoId:r.id})),found:all.length,excluded:all.length-list.length};
}
export function collectProjects(token){
 return discover((route,allow)=>request(b+route,token,null,false,allow),brands);
}
export async function collect(token){
 const [cal,index]=await Promise.all([calendar(token),collectProjects(token)]);
 const value=validate({...cal,...index});
 assert(Math.abs(Date.now()-Date.parse(value.days.at(-1).date))<3*dayMs,'Stale calendar');
 return value;
}
