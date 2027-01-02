import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync,mkdtempSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {collect,collectProjects,parsePublicCalendar,parseGraph,pickPublic,discover,brands,summarize} from './data.mjs';
import {generate,generateBlue,outputFiles,publishFiles} from './render.mjs';

function example(length=365) {
 const days=Array.from({length},(_,i)=>({date:new Date(Date.UTC(2024,0,i+1)).toISOString().slice(0,10),count:0}));
 return {days,total:0,projects:brands.map(({id},i)=>({id,repoId:i+1,created:'2025-01-01',description:'',version:'v2.0.0',language:'TypeScript'})),more:[],found:4,excluded:1};
}
test('Use exactly 364 dates, including the latest date and leap day',()=>{
 const d=example(366);
 d.days[0].count=3;d.days[1].count=7;d.days[2].count=8;d.days[59].count=11;d.days.at(-1).count=5;d.total=34;
 const s=summarize(d);
 assert.equal(s.total,24);assert.equal(s.active,3);assert.equal(s.peak,11);
 assert.equal(s.weeks[0].count,8);assert.equal(s.weeks.at(-1).count,5);assert.equal(s.weeks.length,52);
});
test('A GitHub calendar with 53 weeks still displays only the latest 52',()=>{
 const d=example(371);
 d.days[6].count=3;d.days[7].count=5;d.days.at(-1).count=7;d.total=15;
 const s=summarize(d);
 assert.equal(s.start,d.days[7].date);assert.equal(s.end,d.days.at(-1).date);
 assert.equal(s.total,12);assert.equal(s.weeks.length,52);
 assert.throws(()=>summarize(example(374)));
});
test('Reject partial, duplicate or invalid input',()=>{
 for(const bad of [d=>d.days.pop(),d=>d.days[1].date=d.days[0].date,d=>d.days[10].count='2',d=>d.total=1,d=>d.projects[0].repoId=2,d=>d.projects.pop(),d=>d.projects[0].version=43,d=>d.projects[0].language=false]){
   const d=example();bad(d);assert.throws(()=>generate(d));
 }
});
test('GraphQL and the public calendar represent the same count including a zero',()=>{
 const body='<td data-date="2024-01-02" id="contribution-day-component-1-0"></td><td data-date="2024-01-01" id="contribution-day-component-0-0"></td><tool-tip for="contribution-day-component-0-0">No contributions on January 1st.</tool-tip><tool-tip for="contribution-day-component-1-0">1 contribution on January 2nd.</tool-tip>1 contribution in the last year';
 const a=parsePublicCalendar(body);
 const b=parseGraph({data:{user:{contributionsCollection:{contributionCalendar:{totalContributions:1,weeks:[{contributionDays:[{date:'2024-01-01',contributionCount:0},{date:'2024-01-02',contributionCount:1}]}]}}}}});
 assert.deepEqual(a,b);assert.equal(a.total,1);assert.equal(a.days[0].count,0);
 assert.throws(()=>parseGraph({errors:['incomplete']}));assert.throws(()=>parsePublicCalendar(body.replace('No contributions','Missing')));
});
const prefix='assets/overview/';
const repo=(id,name,extra={})=>({id,name,full_name:'HampusSE/'+name,owner:{login:'HampusSE'},visibility:'public',private:false,archived:false,fork:false,disabled:false,size:5,topics:[],created_at:'2026-03-01T10:00:00Z',...extra});
const self=repo(9000,'HampusSE');
const live=(items,release=null)=>async (url,accept)=>{
 if(url.startsWith('/users/'))return items;
 const item=items.find(r=>url.split('/')[3]===r.name);
 assert.ok(item);
 if(url.endsWith('/releases/latest')){assert.equal(accept,404);return release}
 if(url.endsWith('per_page=1')){assert.equal(accept,409);return item.name==='tiny'?[{sha:'initial'}]:null}
 return item;
};
test('Four latest originals only. Exclude profile, private, fork, archived, disabled, empty, hidden and metadata',async()=>{
 const items=[self,repo(14,'older',{created_at:'2025-01-01T10:00:00Z'}),repo(1,'old'),repo(7,'newest',{created_at:'2026-04-01T00:00:00Z'}),repo(2,'two'),repo(3,'three'),
 repo(4,'forked',{fork:true}),repo(5,'empty',{size:0}),repo(6,'private',{private:true,visibility:'private'}),
 repo(8,'other',{owner:{login:'Other'}}),repo(9,'archive',{archived:true}),repo(10,'optout',{topics:['profile-hide']}),
 repo(11,'disabled',{disabled:true}),repo(12,'.github')];
 const v=await discover(live(items));
 assert.deepEqual(v.projects.map(p=>p.repoId),[7,3,2,1]);
 assert.deepEqual(v.more,[{repoId:14,id:'older'}]);
 assert.equal(v.found,14);assert.equal(v.excluded,9);
 assert(v.projects.every(p=>p.version===null));
 const output=generate({...example(),...v});
 assert.match(output['README.md'],/Fler projekt \(1\)/);
 assert.match(output['README.md'],/HampusSE\/old/);
 assert.doesNotMatch(output['README.md'],/HampusSE\/(?:forked|empty|private|optout|disabled|archive|other|\.github)/);
});
test('A fifth project gets a card without an icon, language or release. A prior project moves to the list',async()=>{
 const first=[self,repo(11,'first'),repo(12,'second'),repo(13,'third'),repo(9,'fourth')];
 const a=await discover(live(first)),b=await discover(live([...first,repo(14,'tiny',{size:0})]));
 assert.equal(a.more.length,0);assert.equal(b.projects[0].id,'tiny');
 assert.equal(a.projects[3].id,b.more[0].id);
 const artifact=generate({...example(),...b});
 assert.match(artifact[prefix+'project-1-light.svg'],/Tiny/);
 assert.match(artifact[prefix+'project-1-light.svg'],/mar 2026/);
 assert.match(artifact['README.md'],/href="https:\/\/github.com\/HampusSE\/tiny"/);
});
test('Pagination includes page two and counts every ID exactly once',async()=>{
 const list=[self,...Array.from({length:101},(_,i)=>repo(i+1,'project-'+i))];
 const api=live(list);
 const value=await discover((url,a)=>url.startsWith('/users/')?url.endsWith('page=1')?list.slice(0,100):list.slice(100):api(url,a));
 assert.equal(value.found,102);assert.equal(value.excluded,1);assert.equal(value.more.length,97);
 assert.deepEqual(value.projects.map(p=>p.repoId),[101,100,99,98]);
 assert.throws(()=>pickPublic([self,self]));
});
test('One homepage repository and no public projects is valid, an incomplete result is rejected',async()=>{
 const v=await discover(live([self]));
 const out=generate({...example(),...v});
 assert.doesNotMatch(out['README.md'],/project-\d/);
 assert(!Object.keys(out).some(k=>k.includes('project-')));
 await assert.rejects(discover(live([])));
 await assert.rejects(discover(live([self,repo(4,'changed',{topics:undefined})])));
 await assert.rejects(discover(live([self,repo(8,'published')],{draft:true,tag_name:'x'})));
});
test('Public text is escaped and only the managed README block changes',async()=>{
 const found=await discover(live([self,repo(3,'code-with-dash',{description:'&"></a><script>alert()</script>',language:'C++'})],{draft:false,prerelease:false,tag_name:'<code>'}));
 const before='First line\n<!-- portfolio:start -->\nold\n<!-- portfolio:end -->\nCustom text\n';
 const value={...example(),...found};
 const a=generate(value,before);
 assert.doesNotMatch(JSON.stringify(a),/<script>|<code>/);
 assert.match(a['README.md'],/^First line\n/);assert.match(a['README.md'],/\nCustom text\n$/);
 assert.throws(()=>generate(value,'No markers'));
 assert.throws(()=>generate(value,before+before));
});
test('Both themes render without activity, executable code, external SVG links or invalid coordinates',()=>{
 const g=generate(example());assert.equal(Object.keys(g).length,9);
 for(const [k,v] of Object.entries(g)){
   if(k.endsWith('.svg'))assert.doesNotMatch(v.replace(/data:image\/(?:jpeg|png);base64,[a-zA-Z0-9+/=]+/g,''),/NaN|Infinity|<script|href="https?:/);
   if(k.includes('weeks-')){assert.equal((v.match(/<g><title>/g)||[]).length,52);assert.match(v,/0 bidrag på 0 aktiva dagar/)}
 }
 assert.notEqual(g[prefix+'weeks-light.svg'],g[prefix+'weeks-dark.svg']);
});
test('A release refreshes one card pair and its alt text. A contribution refreshes the graphs and their alt text',()=>{
 const d=example(),before=generate(d);
 d.projects[1].version='v2.0.1'; const next=generate(d);
 const diff=(a,b)=>Object.keys(a).filter(k=>a[k]!==b[k]).sort();
 assert.deepEqual(diff(before,next),['README.md',prefix+'project-2-dark.svg',prefix+'project-2-light.svg']);
 d.days[122].count=2;d.total=2;
 assert.deepEqual(diff(generate(d),next),['README.md',prefix+'weeks-dark.svg',prefix+'weeks-light.svg']);
});
test('Replaying the job leaves zero changes or temporary files',()=>{
 const dir=mkdtempSync(join(tmpdir(),'overview-'));
 try{
   const a=generate(example());assert.equal(publishFiles(a,dir),9);
   assert.equal(publishFiles(generate(example(),a['README.md']),dir),0);
   assert.equal(readdirSync(dir).length,2);
   for(const [k,v] of Object.entries(outputFiles(a)))assert.equal(readFileSync(join(dir,k),'utf8'),v);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
test('Rotating filenames removes only obsolete generated files and preserves unrelated artwork',()=>{
 const dir=mkdtempSync(join(tmpdir(),'overview-'));
 try{
   const data=example(),first=generate(data);
   publishFiles(first,dir);
   const custom=join(dir,prefix,'weeks-dark-custom.svg');
   writeFileSync(custom,'custom');
   data.total=1;data.days.at(-1).count=1;data.projects[1].version='v3';
   const next=generate(data,first['README.md']);
   assert.equal(publishFiles(next,dir),9);
   assert.equal(readFileSync(custom,'utf8'),'custom');
   const actual=readdirSync(join(dir,prefix)).filter(p=>p!=='weeks-dark-custom.svg');
   assert.equal(actual.length,8);
   for(const file of actual)assert(next['README.md'].includes(prefix+file));
   assert.equal(publishFiles(next,dir),0);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
test('Both GitHub themes use URLs for the exact generated content, even when only the bar positions change',()=>{
 const values=example();
 values.days[20].count=3;
 values.total=3;
 const before=generate(values);
 values.days[20].count=0;
 values.days[27].count=3;
 const after=generate(values,before['README.md']);
 const md=after['README.md'];
 assert.notEqual(before['README.md'],md);
 assert.equal(md.replaceAll(/-[a-f0-9]{12}\.svg/g,''),before['README.md'].replaceAll(/-[a-f0-9]{12}\.svg/g,''));
 for(const [name,svg] of Object.entries(after)){
   if(!name.endsWith('.svg'))continue;
   const url='https://raw.githubusercontent.com/HampusSE/HampusSE/main/'+name.slice(0,-4)+'-'+createHash('sha256').update(svg).digest('hex').slice(0,12)+'.svg';
   assert(md.includes('srcset="'+url+'"'));
   assert.equal(before['README.md'].includes(url),!name.includes('/weeks-'));
 }
});
test('The profile includes the live header, portrait and three project links with self-contained artwork',()=>{
 const g=generate(example()),md=g['README.md'];
 const area=md.split('<!-- portfolio:start -->')[1].split('<!-- portfolio:end -->')[0].trim();
 assert.match(area,/^<p align="center">\s*<a href="https:\/\/github.com\/HampusSE\?tab=repositories"/);
 assert.match(area,/github\.com\/HampusSE\/goteborgspaketet"/);
 assert.equal(area.match(/<picture>/g)?.length,5);
 for(const [name,value] of Object.entries(g)){
   if(name.endsWith('.svg')){
     assert.doesNotMatch(value,/<animate|<script|@keyframes|<set\b|\.gif\b|<foreignObject|href="https?:/i);
     assert.doesNotMatch(value,/<(?:radial|linear)Gradient|<rect [^>]+width="(?:840|83[0-9]|26[0-9]|280)" height="(?:[2-9][0-9]|1\d\d)"/i);
     assert.ok(Buffer.byteLength(value)<135000);
   }
 }
});
test('One full-width link per project with desktop and mobile layouts',()=>{
 const files=generate(example()),md=files['README.md'];
 const widths=[...md.split('<!-- portfolio:start -->')[1].matchAll(/<img width="([0-9]+)%"/g)].map(m=>Number(m[1]));
 assert.deepEqual(widths,[48,50,100,100,100]);
 assert.equal(md.match(/<\/picture><\/a>/g)?.length,4);
 assert.doesNotMatch(md,/<picture>\s|>\s+<img|\s+<\/picture>/);
 assert.equal(new Set([1,2,3].map(p=>files[prefix+'project-'+p+'-dark.svg'].match(/max-width:\d+px/)[0])).size,1);
 const published=outputFiles(files);
 for(const [,p] of md.matchAll(/(?:srcset|src)="(?:\.\/|https:\/\/raw\.githubusercontent\.com\/HampusSE\/HampusSE\/main\/)([^"]+)"/g)){
   assert(p.endsWith('.svg')?Object.hasOwn(published,p):existsSync(new URL('../'+p,import.meta.url)),p);
 }
});
test('Current titles and descriptions fit without truncation. Peaks and zero weeks stay distinct',()=>{
 const d=example();
 d.days.at(-1).count=7; d.days.at(-8).count=7; d.total=14;
 const generated=generate(d);
 for(const [k,v] of Object.entries(generated)){
  if(k.includes('project-'))assert.doesNotMatch(v,/…/);
  if(k.includes('weeks-')){
    assert.equal((v.match(/height="76"/g)||[]).length,2);
    assert.equal((v.match(/height="5"/g)||[]).length,50);
    assert.equal((v.match(/height="76" rx="2" fill="(?:#9bc6ff|#254fb1)"/g)||[]).length,2);
  }
 }
});
test('Weekly counts update without changing the GIF or its reduced-motion versions',()=>{
 const d=example();
 const first=generate(d);
 d.total=3;d.days.at(-1).count=3;
 const after=generate(d,first['README.md']);
 assert.match(after['README.md'],/Hampus Seeberg\. 3 bidrag under de senaste 52 veckorna\. 1 aktiv dag\./);
 assert.match(after['README.md'],/<\/picture><picture><source media="\(prefers-reduced-motion/);
 for(const v of ['dark','light'])for(const ext of ['png','gif']){
   const file='portrait-'+v+'.'+ext;
   assert.ok(after['README.md'].includes('assets/'+file));
   assert.ok(existsSync(new URL('../assets/'+file,import.meta.url)));
   assert(!Object.keys(after).some(k=>k.endsWith(file)));
 }
});
test('Original GIF option persists across refreshes and retains all three rows',()=>{
 const md=generate(example(),'<!-- original-gif -->\n<!-- portfolio:start -->\n<!-- portfolio:end -->')['README.md'];
 for(const v of ['dark','light'])assert(md.includes('assets/profile-'+v+'.gif'));
 assert.doesNotMatch(md,/portrait-|weeks-/);
 assert.deepEqual([...md.matchAll(/<img width="100%" src="\.\/assets\/overview\/project-(\d)-light-[a-f0-9]{12}\.svg/g)].map(m=>m[1]),['1','2','3']);
 assert.equal(generate(example(),md)['README.md'],md);
});
test('The Göteborg card keeps its title and uses the latest version when available',()=>{
 const d=example();
 const goth=d.projects[0];goth.version=null;goth.created='2026-12-27';goth.language='HTML';
 const svg=generate(d)[prefix+'project-1-dark.svg'];
 assert.match(svg,/Göteborgspaketet/); assert.match(svg,/Blender/);
 assert.match(svg,/dec 2026/);goth.version='v1.0';
 assert.match(generate(d)[prefix+'project-1-light.svg'],/v1\.0/);
 const other=d.projects.pop();d.more.push(other);d.projects.unshift({id:'extra',repoId:107,version:null,language:null,description:'',created:'2026-12-27'});d.found++;
 const g=generate(d);
 assert.match(g['README.md'],/Fler projekt \(1\)/);
 assert.match(g['README.md'],/href="https:\/\/github.com\/HampusSE\/avanza-mcp"/);
 assert.match(g[prefix+'project-2-dark.svg'],/Göteborgspaketet/);
});
test('Eight credited commits on an active day update the last bar and preserve the project order',()=>{
 const d=example(); d.days.at(-1).count=1;d.total=1;
 const before=generate(d),a=summarize(d);
 d.days.at(-1).count+=8;d.total+=8;
 const after=generate(d,before['README.md']),b=summarize(d);
 assert.equal(a.active,b.active);assert.equal(b.total-a.total,8);
 assert.deepEqual(a.weeks.slice(0,-1),b.weeks.slice(0,-1));
 assert.equal(b.weeks.at(-1).count,9);
 assert.deepEqual(Object.keys(after).filter(k=>after[k]!==before[k]).sort(),['README.md',prefix+'weeks-dark.svg',prefix+'weeks-light.svg']);
});
test('A new active day slides the 364-day window, including the oldest nonzero date',()=>{
 const d=example();d.days[1].count=3;d.days.at(-1).count=1;d.total=4;
 const first=summarize(d);
 d.days.shift();d.days.push({date:'2024-12-31',count:1});d.total++;
 const second=summarize(d);
 assert.equal(second.active,first.active);
 assert.equal(second.total,first.total-3+1);
 assert.equal(second.weeks.at(-1).count,2);
 d.days.shift();d.total-=3;d.days.push({date:'2025-01-01',count:1});d.total++;
 assert.equal(summarize(d).active,second.active+1);
});
test('A push to an older project does not displace a newly created one or change a stable tag',async()=>{
 const old=repo(28,'older',{created_at:'2023-08-15T00:00:00Z'}),recent=repo(9,'new');
 const api=live([self,old,recent],{draft:false,prerelease:false,tag_name:'v2.1.3'});
 const start=await discover(api);
 old.pushed_at='2026-12-27T00:15:00Z';
 old.updated_at=old.pushed_at;
 assert.deepEqual(await discover(api),start);
 assert.deepEqual(start.projects.map(p=>p.repoId),[9,28]);
});
test('Adding, archiving, hiding or making a project private updates both links and thumbnails',async()=>{
 const all=[self,...brands.map((b,i)=>repo(100+i,b.id))];
 const before=await discover(live(all));
 const first=all.at(-1);
 assert.equal(before.projects[0].repoId,first.id);
 for(const edit of [{archived:true},{topics:['profile-hide']},{visibility:'private',private:true}]){
   const after=await discover(live([...all.slice(0,-1),{...first,...edit}]));
   assert.equal(after.projects.length,2);assert.equal(after.excluded,2);
   assert(!JSON.stringify(generate({...example(),...after})).includes('HampusSE/'+first.name));
 }
});
test('The profile keeps the selected order and never fills vacancies with unrelated repos',async()=>{
 const ids=['goteborgspaketet','seeberg-terminal-desktop','avanza-mcp'];
 const items=[self,...ids.map((id,i)=>repo(100+i,id)),repo(200,'esplay-scout'),repo(201,'esplay-faceit-overhaul'),repo(202,'new'),repo(203,'hampusse-client')];
 for(const hidden of [false,true]){
   const data=await discover(live(items.map(r=>hidden&&r.id===101?{...r,private:true,visibility:'private'}:r)),brands);
   const expected=hidden?[ids[0],ids[2]]:ids;
   assert.deepEqual(data.projects.map(p=>p.id),expected);
   assert.deepEqual(data.more,[]);
   const md=generate({...example(),...data})['README.md'];
   assert.deepEqual([...md.matchAll(/href="https:\/\/github.com\/HampusSE\/([^"]+)"/g)].map(m=>m[1]),expected);
   assert.doesNotMatch(md,/Fler projekt|Scout|Overtime/);
   const blue=generateBlue(data);
   for(const name of ['README.md','README.en.md']){
    assert.equal(blue[name].includes('Seeberg Terminal'),!hidden);
    assert.doesNotMatch(blue[name],/hampusse-client|HampusSE Client|hud\.gif/);
   }
 }
});
test('Read the Göteborg count from the public description without leaving a stale number',()=>{
 const d=example(),p=d.projects[0];
 for(const count of [50,57,100]){
   p.description=count+' modeller från Göteborg';
   const files=generate(d);
   for(const theme of ['dark','light']){
     const card=files[prefix+'project-1-'+theme+'.svg'];
     assert(card.includes(count+' 3D-modeller'));assert(card.includes(count+' modeller från Göteborg'));assert(!card.includes('…'));
   }
 }
 p.description='Göteborg i Blender';
 assert(!generate(d)['README.md'].includes('100 3D-modeller'));
});
test('One tiny repository appears only after the first commit and receives a fallback icon',async()=>{
 const items=[self,repo(13,'tiny',{size:0})];
 const api=live(items);
 const empty=await discover((url,a)=>url.endsWith('per_page=1')?null:api(url,a));
 assert.equal(empty.projects.length,0);
 const fresh=await discover(api);
 assert.equal(fresh.projects.length,1);
 const thumb=generate({...example(),...fresh})[prefix+'project-1-light.svg'];
 assert.match(thumb,/>T<\/text>/);assert(!thumb.includes('data:image/jpeg'));
});
test('The activity profile combines GraphQL days and public REST metadata and fails closed on partial data',async t=>{
 const end=new Date().toISOString().slice(0,10);
 const days=Array.from({length:366},(_,i)=>({date:new Date(Date.parse(end)+(i-365)*86400000).toISOString().slice(0,10),contributionCount:i===365?8:0}));
 const response={data:{user:{contributionsCollection:{contributionCalendar:{totalContributions:8,weeks:[{contributionDays:days}]}}}}};
 const publicData=live([self,repo(42,'avanza-mcp'),repo(43,'new')],{draft:false,prerelease:false,tag_name:'v1.0'});
 t.mock.method(globalThis,'fetch',async (url,options)=>{
   assert.equal(new URL(url).origin,'https://api.github.com');
   assert.equal(options.headers.Authorization,'Bearer mock');
   if(url.endsWith('/graphql')){
     assert.equal(options.method,'POST');
     assert.match(JSON.parse(options.body).query,/contributionCalendar/);
     return Response.json(response);
   }
   return Response.json(await publicData(url.slice('https://api.github.com'.length),404));
 });
 const first=await collect('mock');
 assert.equal(first.total,8);assert.equal(first.projects[0].repoId,42);
 assert.equal(first.projects[0].version,'v1.0');
 response.errors=[{message:'partial'}];await assert.rejects(collect('mock'),/Calendar API unavailable/);
 delete response.errors;
 days.splice(40,1);
 await assert.rejects(collect('mock'),/Calendar gap/);
});

test('Blue refreshes without a calendar request and still rejects incomplete project data',async t=>{
 const publicData=live([self,repo(42,'avanza-mcp')],{draft:false,prerelease:false,tag_name:'v1.0'});
 t.mock.method(globalThis,'fetch',async (url,options)=>{
   const {origin,pathname}=new URL(url);
   assert.equal(origin,'https://api.github.com');
   assert.equal(options.method,'GET');
   assert.equal(options.headers.Authorization,'Bearer mock');
   assert.match(pathname,/^\/(users|repos)\/HampusSE\//);
   return Response.json(await publicData(pathname,404));
 });
 const projects=await collectProjects('mock');
 const files=generateBlue(projects);
 for(const name of ['README.md','README.en.md'])assert.match(files[name],/Avanza MCP/);
 assert.throws(()=>generateBlue({...projects,found:3}),/Public repository count mismatch/);
});
test('Blue profile links to the three demos and repositories in both languages',()=>{
 const data=example();
 data.projects[0].description='50 3D-modeller från Göteborg';
 const files=generateBlue(data),outputs=outputFiles(files);
 assert.equal(Object.keys(outputs).length,18);
 for(const en of [false,true]){
  const md=files[en?'README.en.md':'README.md'];
  assert(md.includes(en?'[Svenska](README.md)':'[English](README.en.md)'));
  assert(md.includes('Galleri/README.md'));
  const terminal='https://github.com/HampusSE/seeberg-terminal-desktop'+(en?'/blob/main/README.en.md':'');
  const comparison=en?'#would-i-have-made-the-same-trades-without-commission':'#hade-jag-gjort-samma-affärer-utan-courtage';
  assert(md.includes('[Seeberg Terminal]('+terminal+')'));
  assert(md.includes('href="'+terminal+comparison+'"'));
  assert(md.includes(en?'#try-it-without-an-account':'#prova-utan-konto'));
  assert(md.includes(en?'50 models':'50 modeller'));
  assert.doesNotMatch(md,/Scout|Overtime|esplay|weeks-|private|\.local\b/i);
  const pictures=[...md.matchAll(/srcset="[^"]+main\/(assets\/overview\/[^"]+)"/g)];
  assert.equal(pictures.length,8);
  for(const [,name] of pictures){
   assert.ok(outputs[name],name);
   const markup=outputs[name].replace(/;base64,[A-Za-z0-9+/=]+/g,'');
   assert.doesNotMatch(markup,/<script|<foreignObject|href="https?:|NaN|undefined/);
   assert(outputs[name].includes('class="small"')||name.includes('skyline'));
  }
  for(const theme of ['dark','light']){
   const lang=en?'en':'sv';
   const header=files[prefix+'skyline-'+lang+'-'+theme+'.svg'];
   assert.doesNotMatch(header,/spelverktyg|game tools/i);
   const replay=files[prefix+'project-2-'+lang+'-'+theme+'.svg'];
   assert.match(replay,/Seeberg Terminal/);
   assert(replay.includes(en?'5 buys':'5 köp')&&replay.includes(en?'11 buys':'11 köp'));
   assert(replay.includes(en?'Compare the trades':'Jämför affärerna'));
   const chart=files[prefix+'project-3-'+(en?'en':'sv')+'-'+theme+'.svg'];
   for(const base of [86024,110024]){
    const label=(100*29820/base).toFixed(1).replace('.',en?'.':',')+(en?'%':' %');
    assert(chart.includes(label));
    assert(chart.includes('stroke-dasharray="'+29820/base*100+' 100"'));
   }
  }
 }
});
test('Refreshing Blue preserves surrounding text, ignores activity churn and removes hidden projects',()=>{
 const dir=mkdtempSync(join(tmpdir(),'blue-test-'));
 try{
  for(const file of ['README.md','README.en.md'])writeFileSync(join(dir,file),'Before\n<!-- portfolio:start -->\n<!-- portfolio:end -->\nAfter\n');
  const data=example();
  assert.equal(publishFiles(generateBlue(data,dir),dir),18);
  data.days.at(-1).count++;data.total++;
  assert.equal(publishFiles(generateBlue(data,dir),dir),0);
  data.projects.shift();data.excluded++;
  const next=generateBlue(data,dir);
  publishFiles(next,dir);
  assert.equal(readdirSync(join(dir,prefix)).length,12);
  for(const file of ['README.md','README.en.md']){
   assert.match(next[file],/^Before\n/);assert.match(next[file],/\nAfter\n$/);
   assert(!next[file].includes('goteborgspaketet'));
   assert(next[file].includes('Seeberg Terminal'));
  }
 }finally{rmSync(dir,{recursive:true,force:true})}
});
