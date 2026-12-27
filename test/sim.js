const {g,st,C}=require('./route.js');const roads=require('./roads.json');
let seed=1;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647,gauss=()=>Math.sqrt(-2*Math.log(rnd()))*Math.cos(6.283*rnd());
const rg=new C.RailGraph();rg.add(roads);
const DIST=13500,STOP=7700;
function truth(){const a=[];let d=0,v=0,hold=0;for(let t=0;t<2000&&d<DIST;t++){const to=d<STOP&&!hold?STOP-d:1e9;
 if(to<8&&hold===0&&v<4){hold=60}if(hold>1){hold--;v=0}else{const tgt=Math.min(45,Math.sqrt(2*0.6*Math.max(0,to-3))+1);v+=Math.max(-1,Math.min(.6,tgt-v))}
 d+=v;a.push({t:t*1000,d,v})}return a}
function run(o){seed=o.seed||7;const tr=new C.Tracker(g),tt=truth(),err=[],raw=[];let line=0,wrong=0,jump=0,back=0,lastPos=null;let n=0;
 for(const q of tt){const p=g.pos(g.advance(st,q.d));let k=1/Math.cosh(p.y/6378137);
  let x=p.x+gauss()*o.noise/k,y=p.y+gauss()*o.noise/k,hd=p.bearing;
  if(o.snap){const c=rg.near({x,y},150,1)[0];if(c){const e=c.e,f=c.s/e.len;x=e.a.x+(e.b.x-e.a.x)*f;y=e.a.y+(e.b.y-e.a.y)*f;const b=Math.atan2(e.ux,e.uy)*180/Math.PI;hd=Math.cos((b-p.bearing)*Math.PI/180)>0?b:b+180;}}
  const lat=(2*Math.atan(Math.exp(y/6378137))-Math.PI/2)*180/Math.PI,lon=x/6378137*180/Math.PI;
  const gap=o.gap&&q.d>9500&&q.t%1e9>0&&(run.g=q.d>9500&&q.d<9500+o.gap);
  if(!gap&&q.t%((o.every||1)*1000)===0)tr.update({lat,lon,acc:Math.max(5,o.noise*1.5),speed:o.bare?null:Math.max(0,q.v+gauss()*.5),heading:o.bare||q.v<2?null:(hd+360)%360,t:q.t});
  const s=tr.predict(q.t);if(!s)continue;const e=g.pos(s);n++;
  if(q.t>20000){err.push(C.dist(e,p));raw.push(C.dist({x,y},p));
   // across-track error: is the dot on the right railway?
   const off=C.offset(o.path,e).off;if(off>30)wrong++;
   if(q.v>3&&Math.cos((e.bearing-p.bearing)*Math.PI/180)<0)back++;}
 }
 const pc=(a,q)=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length*q)];
 return {name:o.name,fixes:n,rawMedian:+pc(raw,.5).toFixed(0),raw95:+pc(raw,.95).toFixed(0),appMedian:+pc(err,.5).toFixed(0),app95:+pc(err,.95).toFixed(0),appMax:+pc(err,.9999).toFixed(0),wrongLinePct:+(100*wrong/err.length).toFixed(1),wrongWayPct:+(100*back/err.length).toFixed(1)}}
const path=g.path(st,14000);
const S=[{name:'Good GPS',noise:8},{name:'Poor GPS',noise:35},{name:'Snapped to roads (the bug)',noise:8,snap:1},{name:'Snapped, no speed/heading',noise:8,snap:1,bare:1},{name:'Fix every 5s, no speed/heading',noise:15,every:5,bare:1},{name:'2 km without signal',noise:8,gap:2000}];
const rows=S.map(o=>{let a=null;for(let i=1;i<=10;i++){const r=run({...o,path,seed:i*97});if(!a)a=r;else for(const k in r)if(k!=='name')a[k]=(k==='appMax')?Math.max(a[k],r[k]):a[k]+(r[k]-a[k])/i}for(const k in a)if(k!=='name')a[k]=+a[k].toFixed(1);return a});
console.table(rows);module.exports={truth};
