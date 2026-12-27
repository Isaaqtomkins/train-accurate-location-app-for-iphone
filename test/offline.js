// First launch saves everything; then the server goes away and tracking must still work.
const {chromium}=require('playwright');const http=require('http'),fs=require('fs');const root=__dirname+'/../app';
const T={html:'text/html',js:'text/javascript',css:'text/css',json:'application/json',png:'image/png'};
const s=http.createServer((q,r)=>{let f=root+q.url;if(f.endsWith('/'))f+='index.html';fs.readFile(f,(e,b)=>{r.writeHead(e?404:200,{'content-type':T[f.split('.').pop()]||''});r.end(b)})}).listen(8124);
(async()=>{const dir=fs.mkdtempSync(require('os').tmpdir()+'/offline-');
// A real on-disk profile, like a phone's.
const c=await chromium.launchPersistentContext(dir,{permissions:['geolocation'],geolocation:{latitude:51.46,longitude:-0.9244,accuracy:12}});const p=await c.newPage();
await p.goto('http://localhost:8124/');const want=JSON.parse(fs.readFileSync(root+'/tracks/index.json')).length+1,t0=Date.now();let n=0;
while(n<want){if(Date.now()-t0>70000)throw new Error('only '+n+' of '+want+' saved');await p.waitForTimeout(500);n=await p.evaluate(async()=>(await (await caches.open('railsnap-tracks-2026-12')).keys()).length)}
console.log(n,'files saved after',Math.round((Date.now()-t0)/1000),'s');
s.close();s.closeAllConnections();await c.setGeolocation({latitude:53.958,longitude:-1.0932,accuracy:12}); // York, never visited
await p.reload();await p.waitForFunction(()=>railsnap.state.shown,null,{timeout:20000});console.log('offline at York, line:',await p.evaluate(()=>railsnap.state.line));await c.close();fs.rmSync(dir,{recursive:true,force:true})})().catch(e=>{console.error(e.message);process.exit(1)});
