import {blueProfile} from './blue.mjs';
import {existsSync,readFileSync,readdirSync,writeFileSync,mkdirSync,renameSync,rmSync,mkdtempSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {collect,brands,summarize} from './data.mjs';

const path=fileURLToPath(new URL('../',import.meta.url));
const swedish=['jan','feb','mar','apr','maj','jun','jul','aug','sep','okt','nov','dec'];
const month=iso=>swedish[Number(iso.slice(5,7))-1];
const date=iso=>Number(iso.slice(8))+' '+month(iso)+' '+iso.slice(0,4);
const number=n=>String(n).replace(/\B(?=(\d{3})+(?!\d))/g,' ');
const ink=dark=>dark?{fg:'#f3f6fc',muted:'#aab7cb',line:'#343e50',accent:'#9bc6ff',low:'#568edb',high:'#8cbcf2'}:
 {fg:'#10172a',muted:'#39465f',line:'#d0d8e5',accent:'#254fb1',low:'#638dc7',high:'#285aaf'};
const rect=(x,y,w,h,rx,fill,stroke='none')=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+rx+'" fill="'+fill+'" stroke="'+stroke+'"/>';
const txt=(x,y,value,size,color,weight=450,more='')=>'<text x="'+x+'" y="'+y+'" fill="'+color+'" font-size="'+size+'" font-weight="'+weight+'" '+more+'>'+value+'</text>';
const centered='text-anchor="middle"';
const end='text-anchor="end"';
function svg(w,h,title,contents,bp){
 return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" role="img" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'"><title>'+title+'</title><style>text{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;font-variant-numeric:tabular-nums}.small{display:none}@media(max-width:'+bp+'px){.small{display:inline}.wide{display:none}}</style>'+contents+'</svg>\n';
}
function card(item,dark){
 const c=ink(dark),{label,caption,logo:id,stamp,language,copy,short}=item;
 const file=id&&id!=='avanza-mcp'&&readFileSync(new URL('icons/'+id+'.jpg',import.meta.url)).toString('base64');
 const thumbnail=(x,y,w,h)=>{
   if(id==='avanza-mcp'){
     // The example account from avanza-mcp/docs/portfolio.sv.svg.
     const bar=(top,label,share)=>txt(18,top,label,15,'#f3f7fc',550)+
       txt(274,top,share.toFixed(1).replace('.',',')+' %',17,'#79e3cc',700,'text-anchor="end"')+
       rect(18,top+9,256,8,3,'#364b65')+rect(18,top+9,256*share/100,8,3,'#66dabc');
     return '<g transform="translate('+x+' '+y+')">'+rect(0,0,w,h,9,'#13243a')+
       txt(18,24,'Fjällverk B · Demokonto',14,'#b9c9dd',600)+
       bar(57,'Bara aktier',34.7)+bar(105,'Med kassan',27.1)+'</g>';
   }
   if(!file){
     const x0=x+w*.5,y0=y+h*.5;
     return '<g fill="none" stroke="'+c.line+'" stroke-width="1.25">'+[.44,.38,.32].map(s=>'<path transform="translate('+x0+' '+y0+') scale('+s*h+')" d="M0 -1L1 -.5v1L0 1l-1-.5v-1ZM-1-.5L0 0l1-.5M0 0v1" stroke-width=".023"/>').join('')+'</g>'+txt(x0,y0+h*.19,esc(label.slice(0,1).toUpperCase()),h*.51,c.fg,700,centered);
   }
   return '<image x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" preserveAspectRatio="'+(id==='hampusse-client'?'xMidYMax slice':'xMidYMid meet')+'"  xlink:href="data:image/jpeg;base64,'+file+'"/>';
 };
 const link=(x,y,k)=>'<path d="M0 14L14 0M1 0h13v13" transform="translate('+x+' '+y+') scale('+k+')" fill="none" stroke="'+c.accent+'" stroke-width="1.9"/>';
 const meta=esc(cut(language,15))+'   /   '+esc(cut(stamp,18));
 const base=rect(0,0,840,1,0,c.line)+thumbnail(0,26,292,146);
 const title=txt(330,63,esc(fit(label,16)),27,c.fg,680,'letter-spacing="-.8"');
 const wide='<g class="wide">'+title+link(815,44,1)+
  copy.map((line,i)=>txt(331,99+23*i,esc(fit(line,29)),16.5,c.muted,425)).join('')+
  txt(331,159,meta,13,c.fg,500,'style="font-family:Consolas,monospace" xml:space="preserve"')+'</g>';
 const narrow='<g class="small">'+
  txt(327,78,esc(fit(label,12.6)),38,c.fg,650,'letter-spacing="-.92"')+link(800,50,1.8)+
  txt(328,128,esc(fit(short,18.3)),28,c.muted,450)+'</g>';
 return svg(840,198,esc(label+' · '+caption+' · '+stamp+' · '+language),base+wide+narrow,580);
}
const ramp=(a,b,p)=>'#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-p)+parseInt(b.slice(i,i+2),16)*p).toString(16).padStart(2,'0')).join('');
function graph(info,dark){
 const {total,active,peak,weeks,start,end:until}=info,c=ink(dark);
 const label=active===1?'aktiv dag':'aktiva dagar';
 const period=date(start)+' – '+date(until);
 const head='Hampus Seeberg. '+number(total)+' bidrag på '+active+' '+label+'. '+period+'. Veckotopp '+number(peak)+' bidrag.';
 const wordmark=readFileSync(new URL('wordmark-'+(dark?'dark':'light')+'.png',import.meta.url)).toString('base64');
 const name='<image width="752" height="480" xlink:href="data:image/png;base64,'+wordmark+'"/>';
 const rule=rect(54,492,648,2,0,dark?'#414853':'#b6bdcc');
 const labelFont='style="font-family:Consolas,monospace" letter-spacing="2.1"';
 const wide='<g class="wide">'+txt(53,545,'AKTIVITET',22,c.muted,650,labelFont)+
   txt(702,545,'52 VECKOR',22,c.accent,570,labelFont+' '+end)+
   txt(51,611,number(total)+' bidrag',total>999999?31:total>9999?38:46,c.fg,600,'letter-spacing="-1.5"')+
   txt(701,610,active+' '+label,34,c.muted,450,end)+'</g>';
 const narrow='<g class="small">'+txt(52,547,number(total)+' bidrag',total>99999?47:62,c.fg,625,'letter-spacing="-1.1"')+
   (total<100000?txt(701,547,'52 veckor',44,c.accent,500,end):'')+txt(52,610,active+' '+label,48,c.muted,450)+'</g>';
 let chart='';
 for(const [i,w] of weeks.entries()){
  const x=54+12.5*i, n=w.count;
  const h=n===0?5:Math.max(9,Math.round(76*n/peak*10)/10);
  const color=n===0?c.line:n===peak?c.accent:ramp(c.low,c.high,n/peak);
  chart+='<g><title>'+date(w.start)+' – '+date(w.end)+', '+n+' bidrag</title>'+rect(x,+(717-h).toFixed(1),8.7,h,2,color)+'</g>';
 }
 return svg(752,760,head,name+rule+wide+narrow+chart,287);
}
function cut(s,n){
 const points=[...s];
 if(points.length<=n)return s;
 return points.slice(0,n-1).join('').trimEnd()+'…';
}
const monthStamp=d=>month(d)+' '+d.slice(0,4);
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function fit(s,units){
 let n=0,value='';
 for(const ch of s){
   n+=/[iIl1j .,:]/.test(ch)?.32:/[MW@%]/.test(ch)?.95:/[A-ZÅÄÖ]/.test(ch)?.73:/[a-z0-9åäö]/.test(ch)?.57:1;
   if(n>units-1)return value.trimEnd()+'…';
   value+=ch;
 }
 return value;
}
function identity(p){
 const brand=brands.find(b=>b.id===p.id);
 const label=brand?.label||p.id.replace(/[_.-]+/g,' ').trim().replace(/^./,x=>x.toUpperCase())||p.id;
 const modelCount=p.id==='goteborgspaketet' && p.description.match(/^(\d{1,4}) (?:3D-)?modeller\b/i)?.[1];
 const text=modelCount?[modelCount+' 3D-modeller från Göteborg, bland annat','treans spårvagn, Feskekôrka och Palmhuset.']:brand?.copy;
 const caption=text?.join(' ')||p.description||'github.com/HampusSE/'+p.id;
 let first=fit(caption,28);
 let copy=[caption];
 if(first!==caption){
   let boundary=first.lastIndexOf(' ');
   if(boundary<6)boundary=first.length-1;
   copy=[caption.slice(0,boundary),caption.slice(boundary).trimStart()];
 }
 return {label,caption,copy:text||copy,short:modelCount?modelCount+' modeller från Göteborg':brand?.short||p.language||'GitHub',logo:brand?.id,language:brand?.tool||p.language||'Projekt',stamp:p.version||monthStamp(p.created)};
}
const raw='https://raw.githubusercontent.com/HampusSE/HampusSE/main/';
const source=(query,file)=>'<source media="'+query+'" srcset="'+raw+file+'">';
const themeSource=(theme,file)=>source('(prefers-color-scheme: '+theme+')',file);
// The raw-content CDN can reuse an older image across different query strings.
// Put the content digest in the filename so each README gets the matching cards.
function outputFile(file,value){
 if(!file.endsWith('.svg'))return file;
 const hash=createHash('sha256').update(value).digest('hex').slice(0,12);
 return file.slice(0,-4)+'-'+hash+'.svg';
}
export function outputFiles(entries){
 return Object.fromEntries(Object.entries(entries).map(([file,value])=>[outputFile(file,value),value]));
}
function picture(entries,stem,width,text){
 const versioned=theme=>{
   const file='assets/overview/'+stem+'-'+theme+'.svg';
   return outputFile(file,entries[file]);
 };
 const dark=versioned('dark'),light=versioned('light');
 return '<picture>'+themeSource('dark',dark)+themeSource('light',light)+'<img width="'+width+'%" src="./'+light+'" alt="'+esc(text)+'"></picture>';
}
const open='<!-- portfolio:start -->',close='<!-- portfolio:end -->';
function portfolio(data,summary,original,entries){
 const a=original.indexOf(open),z=original.indexOf(close);
 if(a<0||z<a||a!==original.lastIndexOf(open)||z!==original.lastIndexOf(close))throw Error('Missing or ambiguous portfolio markers');
 const p=markup=>'<p align="center">\n  '+markup+'\n</p>';
 const cards=data.projects.map((item,i)=>{
   const m=identity(item);
   return p('<a href="https://github.com/HampusSE/'+item.id+'" title="'+item.id+'">'+picture(entries,'project-'+(i+1),100,m.label+' – '+m.caption+' · '+m.stamp)+'</a>');
 }).join('\n\n');
 const older=data.more.map(r=>'<a href="https://github.com/HampusSE/'+r.id+'">'+r.id+'</a>').join(' · ');
 const extra=older?'<details>\n<summary>Fler projekt ('+data.more.length+')</summary>\n\n<p>'+older+'</p>\n</details>':'';
 const graphText='Hampus Seeberg. '+summary.total+' bidrag under de senaste 52 veckorna. '+summary.active+(summary.active===1?' aktiv dag. ':' aktiva dagar. ')+'Veckotopp '+summary.peak+' bidrag.';
 const face='<picture>'+
   source('(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)','assets/portrait-dark.png')+
   source('(prefers-reduced-motion: reduce)','assets/portrait-light.png')+
   themeSource('dark','assets/portrait-dark.gif')+themeSource('light','assets/portrait-light.gif')+
   '<img width="50%" src="./assets/portrait-light.gif" alt="Mitt barndomsfoto som animerad ASCII-konst"></picture>';
 // Adjacent inline images match the source aspect ratio and leave room for rounding.
 const updated=picture(entries,'weeks',48,graphText)+face;
 const classic='<picture><source media="(prefers-color-scheme: dark)" srcset="./assets/profile-dark.gif"><img width="100%" src="./assets/profile-light.gif" alt="Hampus Seeberg. HampusSE Client, Scout och Overtime."></picture>';
 const banner=p('<a href="https://github.com/HampusSE?tab=repositories">'+(original.slice(0,a).includes('<!-- original-gif -->')?classic:updated)+'</a>');
 const body=[banner,cards,extra].filter(Boolean).join('\n\n');
 return original.slice(0,a+open.length)+'\n\n'+body+'\n\n'+original.slice(z);
}
export function generate(data,original=readFileSync(join(path,'README.md'),'utf8')){
 const summary=summarize(data);
 const entries={};
 for(const theme of ['dark','light']){
   for(let pos=0;pos<data.projects.length;pos++){
     const project=data.projects[pos];
     const svg=card(identity(project),theme==='dark');
     entries['assets/overview/project-'+(pos+1)+'-'+theme+'.svg']=svg;
   }
   entries['assets/overview/weeks-'+theme+'.svg']=graph(summary,theme==='dark');
 }
 entries['README.md']=portfolio(data,summary,original,entries);
 return entries;
}
export function generateBlue(data,dir=path){
 const templates=Object.fromEntries(['README.md','README.en.md'].map(file=>[file,readFileSync(join(dir,file),'utf8')]));
 return blueProfile(data,templates,picture);
}
export function publishFiles(entries,dir=path){
 const dest=join(dir,'assets/overview');
 mkdirSync(dest,{recursive:true});
 const outputs=outputFiles(entries);
 const stale=readdirSync(dest,{withFileTypes:true}).filter(item=>item.isFile()&&
   /^(weeks|skyline|project-[1-4])-(?:(?:sv|en)-)?(light|dark)-[a-f0-9]{12}\.svg$/.test(item.name)&&
   !Object.hasOwn(outputs,'assets/overview/'+item.name));
 const tmp=mkdtempSync(join(dir,'.draft-'));
 try{
   mkdirSync(join(tmp,'assets/overview'),{recursive:true});
   const changes=Object.entries(outputs).filter(([name,s])=>!existsSync(join(dir,name))||readFileSync(join(dir,name),'utf8')!==s);
   for(const [name,text] of changes)writeFileSync(join(tmp,name),text);
   for(const [name] of changes)renameSync(join(tmp,name),join(dir,name));
   for(const item of stale)rmSync(join(dest,item.name));
   return changes.length+stale.length;
 }finally{rmSync(tmp,{recursive:true,force:true})}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const data=await collect(process.env.GITHUB_TOKEN);
 const files=generateBlue(data),s=summarize(data);
 console.log('HampusSE',s.start,s.end,s.total,'contributions,',s.active,'active days,',s.peak,'in the most active week.');
 console.log('Public repositories',data.found,'excluded',data.excluded,'cards',data.projects.map(p=>p.id),'older links',data.more.length);
 if(process.argv.includes('--write'))console.log(publishFiles(files),'changed files.');
 else console.log('Preview only. Use --write to refresh generated files and the marked README section.');
}
