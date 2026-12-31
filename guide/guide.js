"use strict";
// Search visible topic text and curated metadata without changing links.
const search=document.querySelector("#article-search");
const topicCards=Array.from(document.querySelectorAll("[data-search]"));
const topicGroups=Array.from(document.querySelectorAll("[data-search-group]"));
const searchStatus=document.querySelector("#search-status");
const emptySearch=document.querySelector("[data-empty-search]");
const normalizeSearch=value=>String(value||"").normalize("NFKC").toLowerCase().replace(/\s+/g," ").trim();
// Equivalent names only: hardware is not inferred from algorithm relevance.
const searchAliases=[
 ["傅里叶","fourier","dft","fft","频谱"],
 ["低通","lowpass","low-pass"],
 ["抗饱和","抗积分饱和","anti-windup","antiwindup"],
 ["无感","无传感","无位置传感","sensorless"],
 ["状态机","state machine","fsm"],
 ["死区","deadtime","dead-time"],
 ["模型预测","模型预测控制","mpc"],
 ["扰动观测器","dob"],
 ["模数转换","adc"],
 ["脉宽调制","pwm"],
 ["串行外设接口","spi"],
 ["永磁同步","pmsm"],
 ["矢量控制","磁场定向","foc"]
];
const searchIndex=new Map(topicCards.map(card=>[card,normalizeSearch(card.dataset.search+" "+card.textContent)]));
function matchesSearchTerm(text,term){
 const aliases=searchAliases.find(group=>group.includes(term))||[term];
 return aliases.some(alias=>{
  if(/^[a-z0-9-]+$/.test(alias)){
   // Avoid PI matching unrelated words such as 'sampling'.
   const escaped=alias.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
   return new RegExp("(^|[^a-z0-9])"+escaped+"($|[^a-z0-9])").test(text);
  }
  return text.includes(alias);
 });
}
function updateTopicSearch(){
 const words=normalizeSearch(search?search.value:"").split(" ").filter(Boolean);
 let shown=0;
 topicCards.forEach(card=>{
  card.hidden=!words.every(word=>matchesSearchTerm(searchIndex.get(card),word));
  if(!card.hidden)shown++;
 });
 topicGroups.forEach(group=>{group.hidden=!Array.from(group.querySelectorAll("[data-search]")).some(card=>!card.hidden);});
 if(emptySearch)emptySearch.hidden=shown>0;
 document.querySelectorAll('.catalog-jumps a').forEach(link=>{
  const target=document.getElementById(link.hash.slice(1));
  link.hidden=!!target&&target.hidden;
 });
 if(searchStatus){
  searchStatus.setAttribute("role","status");
  searchStatus.setAttribute("aria-live","polite");
  searchStatus.textContent=(words.length?"找到 ":"显示 ")+shown+" / "+topicCards.length+" 个专题";
 }
}
if(search){
 search.addEventListener("keydown",event=>{if(event.key==="Escape"&&search.value){search.value="";updateTopicSearch();}});
}
if(topicCards.length){
 // Open the component directory with a visible, editable filter.
 let preset=false;
 const fromTrack=()=>{
  if(search&&location.hash==='#track-hardware'){search.value='硬件链路';preset=true;}
  else if(preset){search.value='';preset=false;}
  updateTopicSearch();
 };
 search?.addEventListener('input',()=>{preset=false;updateTopicSearch();});
 fromTrack();
 window.addEventListener('hashchange',fromTrack);
}
document.querySelectorAll(".copy").forEach(button=>button.addEventListener("click",async()=>{
 const block=button.closest(".code").querySelector("code");
 const label=button.dataset.label||(button.dataset.label=button.textContent);
 try{
   if(!navigator.clipboard)throw new Error();
   await navigator.clipboard.writeText(block.textContent);
   button.textContent="已复制";
 }catch{
   const selection=window.getSelection(),range=document.createRange();
   range.selectNodeContents(block);selection.removeAllRanges();selection.addRange(range);
   button.textContent="已选中，请按 Ctrl+C 或 ⌘C";
 }
 window.setTimeout(()=>button.textContent=label,2400);
}));

// Reflect the reading position without changing focus, history, or scroll.
const chapterLinks=Array.from(document.querySelectorAll('.jump a[href^="#"]'));
const chapters=chapterLinks.map(link=>document.getElementById(link.hash.slice(1))).filter(Boolean);
if(chapters.length&&'IntersectionObserver' in window){
 let scheduled=false;
 const markChapter=()=>{
  scheduled=false;
  const line=window.innerWidth>955?120:45;
  let current=chapters[0];
  for(const chapter of chapters){if(chapter.getBoundingClientRect().top<=line)current=chapter;}
  chapterLinks.forEach(link=>{
   if(link.hash==='#'+current.id)link.setAttribute('aria-current','location');
   else link.removeAttribute('aria-current');
  });
 };
 const queue=()=>{if(!scheduled){scheduled=true;requestAnimationFrame(markChapter);}};
 window.addEventListener('scroll',queue,{passive:true});
 window.addEventListener('resize',queue,{passive:true});
 markChapter();
}

const resetSearch=document.querySelector('[data-search-reset]');
if(resetSearch)resetSearch.addEventListener('click',()=>{
 search.value='';updateTopicSearch();search.focus();
});

// A lesson's return link opens its exact task path, also on file:// URLs.
// Only our native details element is affected; no focus or history is stolen.
function revealTaskPath(hash){
 if(!/^#task-[a-z-]+$/.test(hash||''))return false;
 const target=document.getElementById(hash.slice(1));
 if(!target||target.tagName!=='DETAILS'||!target.classList.contains('task-path'))return false;
 target.open=true;
 return true;
}
if(typeof window!=='undefined'){
 revealTaskPath(window.location.hash);
 window.addEventListener('hashchange',()=>revealTaskPath(window.location.hash));
}

// The chapter index can link straight to any comparison, including with file://.
const evidenceList=document.querySelector('.evidence-grid');
if (evidenceList && typeof window!=='undefined') {
 const revealComparison=()=>{
  const picked=Array.from(evidenceList.querySelectorAll('details.evidence-card'))
     .find(el=>'#'+el.id===window.location.hash);
  if (!picked || picked.open) return;
  picked.open=true;
  requestAnimationFrame(()=>picked.scrollIntoView({block:'start'}));
 };
 revealComparison();
 window.addEventListener('hashchange',revealComparison);
}
