const C=require('../app/core.js');const g=new C.RailGraph();g.add(require('./rail.json'));
// Great Western Main Line, west from near Twyford, through Reading
const c=g.near(C.point(51.4757,-0.8640),300).filter(c=>/Great Western/.test(c.e.way.tags.name))[0];
let st={e:c.e,s:c.s,dir:1};if(g.pos(st).bearing<180)st.dir=-1;
module.exports={g,st,C};
if(require.main===module){const p=g.path(st,14000);console.log(g.edges.length,'edges; start',g.pos(st),'len',p[p.length-1].d,'fork',p.fork,'end',p[p.length-1].lat,p[p.length-1].lon);
let l='';for(const q of p)if(q.e&&q.e.way.tags.name!==l)console.log(Math.round(q.d),l=q.e.way.tags.name);}
