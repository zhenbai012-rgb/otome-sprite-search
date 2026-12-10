'use strict';
/* Check every published state in both languages, including partial frames and
   unselected branches. This is asset coverage, not pixel-perfect playback. */
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto');
const core=require('../dist/dialogue/scene-layout.js'),root=path.resolve(__dirname,'..');
const catalogBytes=fs.readFileSync(path.join(root,'dist/dialogue/catalog.json'));
const manifest=JSON.parse(catalogBytes),read=spec=>{
 const bytes=fs.readFileSync(path.join(root,spec.repositoryPath));
 if(crypto.createHash('sha256').update(bytes).digest('hex')!==spec.sha256)throw new Error('Checksum mismatch: '+spec.repositoryPath);
 const raw=zlib.gunzipSync(bytes);
 if(crypto.createHash('sha256').update(raw).digest('hex')!==spec.jsonSha256)throw new Error('JSON checksum mismatch: '+spec.repositoryPath);
 return JSON.parse(raw);
};
const assets=read(manifest.assets).assets;
const report={version:2,scope:'Published dialogue state and asset coverage; no source images are reconstructed or guessed.',
 inputs:{catalog:crypto.createHash('sha256').update(catalogBytes).digest('hex'),layout:crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'dist/dialogue/scene-layout.js'))).digest('hex')},
 works:{},paragraphs:0,empty:0,reasons:{},languages:{},datasets:{},scenes:[],resources:[]};
const resources=new Map(),byWork=new Map(manifest.works.map(w=>[w.id,w.label]));
function add(counts,key,n=1){counts[key]=(counts[key]||0)+n;}
function counts(){return {paragraphs:0,empty:0,missingScene:0,partial:0,noState:0,approximate:0,reasons:{}};}
function ranges(values){
 const output=[];for(const n of values){const last=output.at(-1);if(last&&last[1]+1===n)last[1]=n;else output.push([n,n]);}return output;
}
for(const dataset of manifest.datasets){
 const stats=counts(),data=read(dataset),language=report.languages[dataset.language]||=counts();
 for(const info of data.scenes){
  const scene=read(info.detail),summary={dataset:dataset.id,id:scene.id,title:scene.title,work:dataset.work,language:dataset.language,...counts(),issues:[]};
  const issues=new Map(),plans=new Map();
  for(const row of scene.rows){
   const state=scene.states[row[5]];
   if(!plans.has(row[5])){
    const initial=core.plan(state,assets),variants=Array.from({length:initial.variants},(_,variant)=>core.plan(state,assets,{variant}));
    plans.set(row[5],{selected:core.plan(state,assets,{variant:core.preferredVariant(state,assets)}),variants});
   }
   const {selected:plan,variants}=plans.get(row[5]);
   const empty=plan.layers.length===0;
   const reason=empty?(core.records(state).length===0?'no_state':plan.missingDetails.some(x=>x.reason==='not_published')?'not_published':plan.missingDetails.some(x=>x.reason==='source_not_found')?'source_not_found':plan.missing.length?'unmapped':'hidden'):null;
   for(const target of [stats,language,summary]){
    target.paragraphs++;if(empty){target.empty++;add(target.reasons,reason);}
    if(plan.status==='missing_scene')target.missingScene++;
    if(plan.status==='partial')target.partial++;
    if(plan.status==='no_state')target.noState++;
    if(plan.approximate)target.approximate++;
   }
   for(const [variant,candidate] of variants.entries())if(candidate.status!=='ready'){
    const key=JSON.stringify([variant,candidate.status,candidate.missingDetails]);
    if(!issues.has(key))issues.set(key,{variant:variants.length>1?variant:null,status:candidate.status,missing:candidate.missingDetails,ordinals:[]});
    issues.get(key).ordinals.push(row[0]);
   }
   // Inspect all alternatives even if the default branch has an image.
   const seen=new Set();
   for(const record of core.records(state))for(const choice of record.alternatives?.length?record.alternatives:[record]){
    if(choice.visible===false||assets[choice.asset]||core.solid(choice.raw))continue;
    const resource=choice.raw||record.slot,key=dataset.work+'|'+resource;
    if(seen.has(key))continue;seen.add(key);
    const evidence=(state.unresolved||[]).find(x=>x.slot===record.slot&&x.resource===choice.raw);
    const why=evidence?.dynamic?'dynamic_reference':evidence?.nativeExists?'not_published':evidence?.nativeExists===false?'source_not_found':'unmapped';
    if(!resources.has(key))resources.set(key,{work:dataset.work,workTitle:byWork.get(dataset.work),resource,reason:why,paragraphs:{},scenes:new Map()});
    const target=resources.get(key);add(target.paragraphs,dataset.language);
    const sceneKey=dataset.id+'/'+scene.id;
    if(!target.scenes.has(sceneKey))target.scenes.set(sceneKey,{dataset:dataset.id,id:scene.id,title:scene.title,ordinals:[]});
    target.scenes.get(sceneKey).ordinals.push(row[0]);
   }
  }
  summary.issues=[...issues.values()].map(({ordinals,...issue})=>({...issue,lines:ranges(ordinals)}));
  report.scenes.push(summary);
 }
 report.datasets[dataset.id]=stats;
 if(dataset.language==='zh'){
  report.works[dataset.work]=stats;report.paragraphs+=stats.paragraphs;report.empty+=stats.empty;
  for(const [reason,n] of Object.entries(stats.reasons))add(report.reasons,reason,n);
 }
}
report.resources=[...resources.values()].map(({scenes,...item})=>({...item,scenes:[...scenes.values()].map(({ordinals,...s})=>({...s,lines:ranges(ordinals)}))})).sort((a,b)=>a.work.localeCompare(b.work)||a.resource.localeCompare(b.resource,'en'));
const serialized=JSON.stringify(report)+'\n',target=process.argv.slice(2).find(arg=>!arg.startsWith('--'));
if(process.argv.includes('--check')){
 const file=target||path.join(root,'dist/dialogue/visual-audit.json');
 if(fs.readFileSync(file,'utf8')!==serialized)throw new Error('Visual audit is stale. Run node scripts/audit-dialogue-visuals.cjs dist/dialogue/visual-audit.json');
}else if(target)fs.writeFileSync(target,serialized);
console.log(JSON.stringify({status:'passed',works:report.works,languages:report.languages,scenePayloads:report.scenes.length,missingResources:report.resources.length,resourceReasons:report.resources.reduce((out,r)=>(add(out,r.reason),out),{})}));
