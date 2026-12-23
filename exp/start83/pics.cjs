// node pics.cjs day|night|both  -> PNG 876x552 per map in raw/
const {chromium}=require("/home/tijs/colonist-w47/node_modules/playwright"),fs=require("fs");const w=process.argv[2]||"day",only=process.argv[3]?.split(","),R="/tmp/claude-1000/s/981030981086/scratchpad/w83/raw/";fs.mkdirSync(R,{recursive:true});
(async()=>{const b=await chromium.launch({args:["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"]});try{const p=await b.newPage({viewport:{width:396,height:276},deviceScaleFactor:2});p.on("pageerror",e=>console.log("ERR",e.message));p.on("console",m=>m.type()==="error"&&console.log(m.text()));await p.goto("http://localhost:9611/pic.html");await p.waitForFunction(()=>window.ready);
for(const id of only||["island","fog","double","seafarers","lake","isthmus","shape","randsea"])for(const n of w==="both"?[0,1]:[w==="night"?1:0]){const t=Date.now();
const d=await p.evaluate(([id,n])=>{const d=window.pic(id,!!n);const c=document.getElementById("c");c.paintNow();const u=c.toDataURL("image/png");window.last.dispose();return[d,u]},[id,n]);fs.writeFileSync(R+id+(n?"-night":"")+".png",Buffer.from(d[1].split(",")[1],"base64"));console.log(id,n,d[0].toFixed(1),Date.now()-t)}
// contact sheet
}finally{await b.close()}})()
