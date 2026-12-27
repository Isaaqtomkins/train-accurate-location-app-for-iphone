const {chromium}=require('playwright');const http=require('http'),fs=require('fs'),P=require('path');const out=process.argv[2],live=process.argv[3]==='live';
const T={html:'text/html',js:'text/javascript',css:'text/css',json:'application/json',svg:'image/svg+xml',png:'image/png',webmanifest:'application/manifest+json'};
const root=P.join(__dirname,'../app');
const srv=http.createServer((q,r)=>{let f=P.join(root,q.url.split('?')[0]);if(f.endsWith('/'))f+='index.html';fs.readFile(f,(e,b)=>{r.writeHead(e?404:200,{'content-type':T[f.split('.').pop()]||''});r.end(b)})}).listen(8123);
(async()=>{const b=await chromium.launch(live?{proxy:{server:process.env.HTTPS_PROXY,bypass:'localhost'}}:{});
 if(!fs.existsSync(root+'/icon-512.png')){for(const s of[180,512]){const p=await b.newPage({viewport:{width:s,height:s}});await p.setContent(`<body style="margin:0">${fs.readFileSync(__dirname+'/icon.svg','utf8').replace('viewBox','width="'+s+'" height="'+s+'" viewBox')}`);await p.screenshot({path:`${root}/icon-${s}.png`});await p.close()}}
 const c=await b.newContext({viewport:{width:393,height:852},hasTouch:true,isMobile:true,locale:'en-GB',permissions:['geolocation'],geolocation:{latitude:51.4,longitude:0},serviceWorkers:live?'block':'allow'});
 const p=await c.newPage();p.on('pageerror',e=>console.log('PAGEERROR',e.message));p.on('console',m=>m.type()==='error'&&console.log('console',m.text().slice(0,160)));
 const style={version:8,sources:{},layers:[{id:'b',type:'background',paint:{'background-color':'#dfe7ec'}}]};
 const posts=[];
 if(!live){await c.route('**/tiles.openfreemap.org/**',r=>r.fulfill({json:style}));
  await c.route('**/overpass*/**',r=>{const q=new URLSearchParams(r.request().postData()).get('data');posts.push(q.slice(0,90));
   r.fulfill({json:{elements:JSON.parse(fs.readFileSync(__dirname+(/around/.test(q)?'/roads.json':'/rail.json')))}})})}
const S=()=>p.evaluate(()=>railsnap.state),off=async()=>{const x=await p.evaluate(()=>{const m=document.querySelector('.me').getBoundingClientRect();return[m.x+m.width/2,m.y+m.height/2]});return x.map(Math.round)};
 const show=async n=>{const s=await S();console.log(n,'mode',s.mode,'follow',s.follow,'zoom',s.zoom.toFixed(1),'bearing',s.bearing.toFixed(0),'pitch',s.pitch.toFixed(0),'dot at px',await off(),'button',await p.getAttribute('#locate','data-mode'));await p.screenshot({path:`${out}/${n}.png`})};
 const cdp=await c.newCDPSession(p),touch=(type,pts)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:pts.map(([x,y],id)=>({x,y,id}))});
 const {g,st}=require('./route.js');let d=1500;const at=()=>g.pos(g.advance(st,d)),set=()=>{const q=at();return c.setGeolocation({latitude:q.lat+.0003,longitude:q.lon,accuracy:12})};
 await set();const feed=setInterval(()=>{d+=30;set().catch(()=>{})},1000);
 await p.goto('http://localhost:8123/');await p.waitForFunction(()=>railsnap.state.shown,null,{timeout:45000});await p.waitForTimeout(4000);await show('north');
 await p.tap('#locate');await p.waitForTimeout(4000);await show('heading');
 await touch('touchStart',[[200,300]]);for(let i=1;i<9;i++){await touch('touchMove',[[200+i*12,300+i*10]]);await p.waitForTimeout(30)}await touch('touchEnd',[]);await p.waitForTimeout(500);await show('panned');
 await p.tap('#out');await p.waitForTimeout(500);await p.tap('#out');await p.waitForTimeout(1500);await show('lookahead');
 await p.tap('#locate');await p.waitForTimeout(2500);await show('recentred');
 await p.tap('#in');await p.waitForTimeout(1500);await show('plus');await p.tap('#out');await p.waitForTimeout(1500);
 await touch('touchStart',[[170,400],[220,400]]);for(let i=1;i<9;i++){await touch('touchMove',[[170-i*8,400],[220+i*8,400]]);await p.waitForTimeout(30)}await touch('touchEnd',[]);await p.waitForTimeout(1200);await show('pinched');
 await p.tap('#compass');await p.waitForTimeout(3000);await show('compass');
 clearInterval(feed);await p.waitForTimeout(300);const s=await S(),q=at();console.log('cells',s.cells,'metres from truth',Math.hypot((s.shown.lat-q.lat)*111320,(s.shown.lon-q.lon)*111320*.623).toFixed(0));
 await b.close();srv.close()})().catch(e=>{console.error(e);process.exit(1)});
