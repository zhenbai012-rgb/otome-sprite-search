'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const outcomes=new Map(),requests=[];
class Node{
 constructor(){this.attributes={};this.dataset={};this.events={};this.isConnected=true;this.classes=new Set();this.classList={add:c=>this.classes.add(c),remove:c=>this.classes.delete(c)};}
 setAttribute(k,v){this.attributes[k]=String(v);}getAttribute(k){return this.attributes[k];}
 addEventListener(type,fn){this.events[type]=fn;}fire(type){this.events[type]?.();}
}
class Image{
 set src(url){requests.push(url);queueMicrotask(()=>{assert.ok(outcomes.has(url),'Unexpected source '+url);(outcomes.get(url)?this.onload:this.onerror)();});}
}
const context=vm.createContext({Image,document:{createElementNS:()=>new Node()}});
vm.runInContext(fs.readFileSync(require.resolve('../dist/dialogue/scene-view.js'),'utf8'),context);
const makeView=()=>Object.assign(Object.create(context.DialogueSceneView.prototype),{resolve:x=>x,cache:new Map(),prefix:'test-',ticket:1,failedImages:new Set(),element:new Node(),loadWarning:new Node()});
const settle=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
 const raw='https://raw.githubusercontent.com/zhenbai012-rgb/otome-sprite-search/main/cg-assets/previews/sample.webp';
 const cdn='https://cdn.jsdelivr.net/gh/zhenbai012-rgb/otome-sprite-search@main/cg-assets/previews/sample.webp';
 outcomes.set(raw,false);outcomes.set(cdn,false);
 const a=makeView(),thumbnail=a.image({id:'cg',file:raw,thumb:'/thumb.webp'},{},1);
 await settle();assert.equal(thumbnail.getAttribute('href'),'/thumb.webp');assert.equal(a.failedImages.size,0,'A failed full-size image must retain a working thumbnail');
 thumbnail.fire('error');await settle();assert.equal(a.failedImages.size,1);assert.equal(a.loadWarning.hidden,false);assert.match(a.loadWarning.textContent,/加载失败/);
 outcomes.set('/full.webp',true);
 const b=makeView(),full=b.image({file:'/full.webp',thumb:'/bad-thumb.webp'},{},1);full.fire('error');await settle();
 assert.equal(full.getAttribute('href'),'/full.webp');assert.equal(b.failedImages.size,0,'The full image rescues a failed thumbnail');
 full.fire('load');assert.ok(!full.classes.has('layer-unavailable'));
 outcomes.set(cdn,true);
 const c=makeView(),mirrored=c.image({file:raw,thumb:'/thumb.webp'},{},1);await settle();assert.equal(mirrored.getAttribute('href'),cdn,'Use the exact public asset mirror when raw GitHub fails');
 const before=requests.length,shared=makeView();shared.image({file:'/full.webp',thumb:'/thumb.webp'},{},1);shared.image({file:'/full.webp',thumb:'/thumb.webp'},{},1);await settle();assert.equal(requests.length-before,1,'Share in-flight full-size downloads');
 const stale=makeView(),old=stale.image({file:'/full.webp',thumb:'/thumb.webp'},{},1);stale.ticket=2;old.fire('error');await settle();assert.equal(old.getAttribute('href'),'/thumb.webp');assert.equal(stale.failedImages.size,0,'A late callback cannot change the next frame');
 const simple=makeView(),single=simple.image({file:'/single.webp',thumb:'/single.webp'},{},1);single.fire('error');assert.equal(simple.failedImages.size,1,'Same-source image errors are visible too');
 console.log(JSON.stringify({status:'passed',checks:['thumbnail retained','full image fallback','exact asset mirror','shared requests','stale callbacks ignored','visible total failure']}));
})().catch(error=>{console.error(error);process.exitCode=1;});
