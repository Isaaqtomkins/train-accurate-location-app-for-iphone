// Checks the shipped track files: stations across the UK and Ireland should have a railway close by.
const C=require('../app/core.js'),fs=require('fs'),T=__dirname+'/../app/tracks/';const known=new Set(require(T+'index.json'));
const P={'London Paddington':[51.5170,-0.1774],'Clapham Junction':[51.4642,-0.1705],'Birmingham New St':[52.4778,-1.8985],'York':[53.9580,-1.0932],'Edinburgh Waverley':[55.9521,-3.1890],'Cardiff Central':[51.4760,-3.1791],'Penzance':[50.1217,-5.5325],'Inverness':[57.4799,-4.2234],'Dublin Heuston':[53.3464,-6.2927]};
let bad=0;for(const[n,[a,b]]of Object.entries(P)){const id=C.cellOf(a,b),t=Date.now(),g=new C.RailGraph();if(known.has(id))g.add(C.unpack(JSON.parse(fs.readFileSync(T+id+'.json'))));const q=g.near(C.point(a,b),200),ms=Date.now()-t;if(!q.length)bad++;
 const k=new C.Tracker(g),t2=Date.now();for(let i=0;i<20;i++)k.update({lat:a+i*.0002,lon:b,acc:10,speed:20,heading:null,t:i*1000});console.log(n,'nearest track',q[0]?q[0].d.toFixed(0)+' m':'NONE','load',ms,'ms, per fix',((Date.now()-t2)/20).toFixed(1),'ms')}
process.exit(bad?1:0);
