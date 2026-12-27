// Records from a fake microphone, first offline, then online, and checks what the server receives.
const {chromium}=require('playwright');const http=require('http'),fs=require('fs');const root=__dirname+'/../app',out=process.argv[2];
const T={html:'text/html',js:'text/javascript',css:'text/css',json:'application/json',svg:'image/svg+xml',png:'image/png'};let up=false,got=[];
const s=http.createServer((q,r)=>{if(q.method==='POST'){let b=[];q.on('data',d=>b.push(d));q.on('end',()=>{if(up)got.push(Buffer.concat(b));r.writeHead(up?200:503);r.end()});return}
 let f=root+q.url;if(f.endsWith('/'))f+='index.html';fs.readFile(f,(e,b)=>{r.writeHead(e?404:200,{'content-type':T[f.split('.').pop()]||''});r.end(b)})}).listen(8125);
(async()=>{const b=await chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
const c=await b.newContext({viewport:{width:393,height:852},hasTouch:true,isMobile:true,permissions:['microphone']});const p=await c.newPage();p.on('pageerror',e=>console.log('PAGEERROR',e.message));
await p.goto('http://localhost:8125/');await p.waitForTimeout(800);await p.screenshot({path:out+'/start.png'});
await p.tap('#tab-feedback');await p.screenshot({path:out+'/fb.png'});
await p.tap('#mic');await p.waitForTimeout(3000);await p.screenshot({path:out+'/rec.png'});await p.tap('#mic');await p.waitForTimeout(800);console.log('no signal:',await p.innerText('#fbmsg'));
await p.reload();up=true;await p.evaluate(()=>dispatchEvent(new Event('online')));await p.waitForTimeout(1000);
console.log('received after reopening:',got.length,'bytes',got[0]?.length);console.log(got[0]?.toString('latin1').match(/name="[^"]+"(; filename="[^"]+")?/g));
await p.tap('#tab-feedback');await p.tap('#typed summary');await p.fill('#words','Dot was slow near Reading');await p.tap('#send');await p.waitForTimeout(800);console.log('typed:',await p.innerText('#fbmsg'),got.length);
await p.screenshot({path:out+'/sent.png'});await b.close();s.close();s.closeAllConnections()})().catch(e=>{console.error(e);process.exit(1)});
