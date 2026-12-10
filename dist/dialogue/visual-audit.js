(function(){
 'use strict';
 const $=id=>document.getElementById(id),node=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=String(text);return e;};
 const reasons={not_published:'原图未收入网站',source_not_found:'原提取记录未找到原图',dynamic_reference:'动态资源名尚未确定',unmapped:'尚未对应'};
 const states={missing_scene:'主画面原图未收录',partial:'部分素材缺失',no_state:'未记录画面状态',hidden:'当前分支无可显示图层'};
 let report,titles={},shown=0,filtered=[];
 function link(scene,ordinal=0,label=scene.title){
  const a=node('a',label),query=new URLSearchParams({dataset:scene.dataset,scene:scene.id,line:String(ordinal)});a.href='./?'+query;a.target='_blank';a.rel='noopener';return a;
 }
 function lineLinks(scene,lines){
  const group=node('span');for(const [i,[first,last]] of lines.entries()){
   if(i)group.append(document.createTextNode('、'));
   group.append(link(scene,first,first===last?'第 '+(first+1)+' 句':'第 '+(first+1)+'–'+(last+1)+' 句'));
  }return group;
 }
 function appendScenes(){
  const fragment=document.createDocumentFragment();
  for(const scene of filtered.slice(shown,shown+60)){
   const tr=node('tr'),title=node('td');title.append(node('small',titles[scene.work]),node('br'),link(scene));tr.append(title);
   for(const key of ['paragraphs','empty','missingScene','partial','noState'])tr.append(node('td',scene[key]));
   const issues=node('td');
   for(const issue of scene.issues){const details=node('details');details.append(node('summary',(issue.variant==null?'':'画面 '+(issue.variant+1)+' · ')+states[issue.status]),lineLinks(scene,issue.lines));
    if(issue.missing.length){const list=node('ul');for(const missing of issue.missing)list.append(node('li',(missing.resource||missing.slot)+'：'+reasons[missing.reason]));details.append(list);}
    issues.append(details);
   }
   if(!scene.issues.length)issues.append(node('span','引用完整；复杂演出仍可能为静态近似'));
   tr.append(issues);fragment.append(tr);
  }$('scenes').append(fragment);shown=Math.min(shown+60,filtered.length);$('more').hidden=shown>=filtered.length;
  $('scene-count').textContent=`${filtered.length} 个章节 · 已显示 ${shown}`;
 }
 function render(){
  const language=$('language').value,work=$('work').value,query=$('query').value.trim().toLowerCase();
  $('totals').replaceChildren();
  for(const [id,stats] of Object.entries(report.datasets)){
   if(!id.endsWith('-'+language)||(work&&!id.startsWith(work+'-')))continue;
   const tr=node('tr');tr.append(node('td',titles[id.slice(0,2)]));for(const key of ['paragraphs','empty','missingScene','partial','noState'])tr.append(node('td',stats[key]));$('totals').append(tr);
  }
  filtered=report.scenes.filter(s=>s.language===language&&(!work||s.work===work)&&(!query||s.title.toLowerCase().includes(query))&&(!$('problems').checked||s.issues.length));
  shown=0;$('scenes').replaceChildren();appendScenes();
  $('resources').replaceChildren();
  for(const resource of report.resources){
   const scenes=resource.scenes.filter(s=>s.dataset.endsWith('-'+language)&&(!query||s.title.toLowerCase().includes(query)));
   if(!scenes.length||(work&&resource.work!==work))continue;
   const tr=node('tr'),code=node('td',resource.resource);code.className='code';tr.append(node('td',resource.workTitle),code,node('td',reasons[resource.reason]),node('td',scenes.reduce((n,s)=>n+s.lines.reduce((m,[a,b])=>m+b-a+1,0),0)));
   const cell=node('td'),details=node('details');details.append(node('summary',scenes.length+' 个章节'));for(const scene of scenes){const p=node('p');p.append(link(scene,scene.lines[0][0]),node('br'),lineLinks(scene,scene.lines));details.append(p);}cell.append(details);tr.append(cell);$('resources').append(tr);
  }
 }
 fetch('visual-audit.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.json();}).then(data=>{
  report=data;titles=Object.fromEntries(report.resources.map(r=>[r.work,r.workTitle]));for(const [id,title] of Object.entries(titles))$('work').add(new Option(title,id));
  const total=Object.values(report.languages).reduce((n,s)=>n+s.paragraphs,0);
  $('status').textContent=`已检查 ${total.toLocaleString()} 段文本、${report.scenes.length.toLocaleString()} 份场景数据，发现 ${report.resources.length} 项缺失资源引用（按作品与路径去重）。`;
  for(const id of ['language','work','query','problems'])$(id).addEventListener(id==='query'?'input':'change',render);$('more').addEventListener('click',appendScenes);render();
 }).catch(error=>{$('status').textContent='核对报告未能读取，请刷新重试。'+error.message;});
})();
