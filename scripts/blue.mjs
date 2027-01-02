import {readFileSync} from 'node:fs';
import {brands,validateProjects} from './data.mjs';

const root='https://github.com/HampusSE/';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const palette=dark=>dark?['#e5edf8','#82b6ff','#364661']:['#12243c','#134b9e','#b6c8df'];
const file64=name=>readFileSync(new URL('../'+name,import.meta.url)).toString('base64');
const image=(type,name,x,y,w,h,fit='slice')=>`<image x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid ${fit}" xlink:href="data:image/${type};base64,${file64(name)}"/>`;
const text=(x,y,s,size,col,weight=500,extra='')=>`<text x="${x}" y="${y}" fill="${col}" font-size="${size}" font-weight="${weight}" ${extra}>${esc(s)}</text>`;
const mono='font-family="Consolas,monospace" letter-spacing="1.5"';
const svg=(title,h,body)=>`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" role="img" width="960" height="${h}" viewBox="0 0 960 ${h}" font-family="Arial,sans-serif"><title>${esc(title)}</title>
<style>.small{display:none}@media(max-width:610px){.small{display:inline}.wide{display:none}}</style>
${body}</svg>\n`;

function header(dark,en){
 const [ink,blue]=palette(dark);
 const face=image('png','assets/portrait-'+(dark?'dark':'light')+'.png',658,0,270,205,'meet');
 const skyline=readFileSync(new URL('./skyline.svg',import.meta.url),'utf8').trim();
 const tagline=en?'3D models, stock market tools and Avanza MCP.':'3D-modeller, börsverktyg och Avanza MCP.';
 return svg('Hampus Seeberg · '+tagline,308,
  face+text(22,39,'H A M P U S S E    /    '+(en?'SELECTED WORK':'UTVALDA PROJEKT'),16,blue,600,mono)+
  text(18,127,'Hampus',84,ink,700,'letter-spacing="-5"')+
  text(368,127,'Seeberg',85,blue,500,'font-family="Georgia,serif" font-style="italic" letter-spacing="-4"')+
  text(23,174,tagline,25,ink)+`<g color="${blue}">${skyline}</g>`);
}

// Simulated buys in seeberg-terminal-desktop/docs/handelskostnader.png.
// The two replays first diverge at 09:37 on the 09:30–10:19 timeline.
export function terminalReplay(en){
 const blue='#a7ccff',mint='#64ebca',white='#eff6ff';
 function row(y,label,buys,color){
  const bars=Array.from({length:11},(_,i)=>
   `<rect x="${17+i*22}" y="${y+8}" width="19" height="9" rx="2" fill="${i<buys?color:'#314057'}"/>`).join('');
  return text(17,y,label,18,white,500)+text(256,y,buys+(en?' buys':' köp'),22,color,700,'text-anchor="end"')+bars;
 }
 return `<rect width="274" height="148" rx="9" fill="#101a2a"/>
  <path d="M18 13v16l13-8Z" fill="${blue}"/>
  <path d="M107 21h147" stroke="#41536d" stroke-width="4" stroke-linecap="round"/>
  <path d="M107 21h21" stroke="${blue}" stroke-width="4" stroke-linecap="round"/>
  <circle cx="128" cy="21" r="6" fill="${blue}"/>`+
  text(41,28,'09:37',19,blue,600,'font-family="Consolas,monospace"')+
  row(66,en?'With commission':'Med courtage',5,blue)+
  row(115,en?'No commission':'Utan courtage',11,mint);
}

// Same fictional holding, two denominators from avanza-mcp/examples/portfolio.ts.
function portfolioChart(en){
 const teal='#64ebca',sky='#88bfff',white='#effaff';
 function row(r,base,color,y,what){
  const ratio=29820/base;
  const percent=(100*ratio).toFixed(1).replace('.',en?'.':',')+(en?'%':' %');
  const circle=`<circle cx="61" cy="74" r="${r}" fill="none" stroke-width="10"/>`;
  return circle.replace('/>',' stroke="#263f53"/>')+
    circle.replace('/>',` stroke="${color}" pathLength="100" stroke-dasharray="${ratio*100} 100" transform="rotate(-90 61 74)" stroke-linecap="round"/>`)+
    text(126,y,what,23,white,500)+text(125,y+35,percent,36,color,700,'letter-spacing="-1"');
 }
 return `<rect width="274" height="148" rx="9" fill="#0c2235"/>`+
  row(45,86024,teal,26,en?'Stocks':'Aktier')+
  row(29,110024,sky,96,en?'Total':'Totalt')+
  text(61,80,'FJV',17,white,700,'text-anchor="middle" font-family="monospace"');
}

function info(p,en){
 const base=root+p.id,repo=base+(en?'/blob/main/README.en.md':'');
 const label=brands.find(b=>b.id===p.id)?.label;
 const count=p.description.match(/^(\d{1,4}) (?:3D-)?modeller\b/i)?.[1];
 switch(p.id){
  case 'goteborgspaketet':return {label,repo,tech:'BLENDER',sub:(count?count+' ':'')+(en?'models for Blender and game engines':'modeller för Blender och spelmotorer'),
    cta:en?'Browse models':'Se alla modeller',href:base+'/blob/main/Galleri/README.md'};
  case 'seeberg-terminal-desktop':return {label,repo,tech:'WINDOWS',sub:en?'Replay a trading day with and without commission':'Spela upp en börsdag med och utan courtage',
    cta:en?'Compare the trades':'Jämför affärerna',href:repo+(en?'#would-i-have-made-the-same-trades-without-commission':'#hade-jag-gjort-samma-affärer-utan-courtage'),
    alt:en?'The simulation made 5 buys with commission and 11 without.':'I simuleringen blev det 5 köp med courtage och 11 utan.'};
  case 'avanza-mcp':return {label,repo,tech:'TYPESCRIPT',sub:en?'Explore a portfolio with fictional holdings':'Analysera en portfölj med fiktiva innehav',
    cta:en?'Try without BankID':'Prova utan BankID',href:repo+(en?'#try-it-without-an-account':'#prova-utan-konto'),
    alt:en?'Fjällverk B, 34.7% of stocks and 27.1% including cash.':'Fjällverk B, 34,7 % av aktierna och 27,1 % med kassan.'};
  default:throw Error('Missing profile artwork for '+p.id);
 }
}

function card(p,i,m,dark,en){
 const [ink,blue,line]=palette(dark);
 const visual=p.id==='avanza-mcp'?portfolioChart(en):
   p.id==='seeberg-terminal-desktop'?terminalReplay(en):image('jpeg','scripts/icons/'+p.id+'.jpg',0,0,274,148);
 const index=String(i+1).padStart(2,'0')+'  /  '+m.tech;
 const wide=text(308,49,index,15,blue,600,mono)+text(306,91,m.label,35,ink,700,'letter-spacing="-1.3"')+
    text(307,126,m.sub,21,ink)+text(307,158,m.cta,18,blue,600);
 const small=text(307,80,m.label,44,ink,700,'letter-spacing="-1"')+text(308,133,m.cta,32,blue,600);
 return svg([m.label,m.sub,m.alt,m.cta].filter(Boolean).join(' · '),183,
   `<path d="M0 1H960" stroke="${line}"/><g transform="translate(0 18)">${visual}</g>
   <g class="wide">${wide}</g><g class="small">${small}</g>
   <path d="M911 103l24-24m-24 0h24v24" fill="none" stroke="${blue}" stroke-width="3"/>`);
}

export function blueProfile(data,templates,picture){
 validateProjects(data);
 const entries={};
 for(const en of [false,true]){
  const lang=en?'en':'sv',file=en?'README.en.md':'README.md';
  const items=data.projects.map(p=>info(p,en));
  function artwork(stem,alt,draw){
   const key=stem+'-'+lang;
   for(const theme of ['dark','light'])entries['assets/overview/'+key+'-'+theme+'.svg']=draw(theme==='dark');
   return picture(entries,key,100,alt);
  }
  const head=artwork('skyline','Hampus Seeberg · Göteborg',dark=>header(dark,en));
  const language=en?'[Svenska](README.md) · **English**':'**Svenska** · [English](README.en.md)';
  const rows=items.map((m,i)=>{
   const alt=[m.label,m.sub,m.alt,m.cta].filter(Boolean).join(' · ');
   const art=artwork('project-'+(i+1),alt,dark=>card(data.projects[i],i,m,dark,en));
   return '<a href="'+m.href+'">'+art+'</a>';
  });
  const links=items.map(m=>'['+m.label+']('+m.repo+')').join(' · ');
  const content=[head,language,...rows,links].join('\n\n');
  const start='<!-- portfolio:start -->',end='<!-- portfolio:end -->';
  const original=templates[file],a=original.indexOf(start),z=original.indexOf(end);
  if(a<0||z<a||a!==original.lastIndexOf(start)||z!==original.lastIndexOf(end))throw Error('Invalid portfolio markers in '+file);
  entries[file]=original.slice(0,a+start.length)+'\n\n'+content+'\n\n'+original.slice(z);
 }
 return entries;
}
