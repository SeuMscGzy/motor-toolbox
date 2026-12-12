/* Each chart retains its desktop renderer. Phone readers switch between the
   whole recording and its full-resolution, horizontally scrollable trace. */
(function(){
document.querySelectorAll('.instrument-chart-scroll,.chart-scroll,.scope-scroll,.trace-window,.plot-box').forEach(p=>{
const svg=p.querySelector(':scope > svg[id]');if(!svg)return;
const bar=document.createElement('div'),info=document.createElement('span'),button=document.createElement('button');
bar.className='phone-chart-tools';button.type='button';button.setAttribute('aria-controls',svg.id);
p.classList.add('phone-chart-pane','phone-chart-fit');p.before(bar);bar.append(info,button);
function show(){const fit=p.classList.contains('phone-chart-fit');button.textContent=fit?'放大查看':'返回全图';info.textContent=fit?'全图 · 查看整体趋势':'细节 · 左右滑动图表';button.setAttribute('aria-label',fit?'放大查看波形细节':'返回全图查看整体趋势');if(fit)p.scrollLeft=0;}
button.onclick=()=>{p.classList.toggle('phone-chart-fit');show();};show();if(!p.hasAttribute('tabindex'))p.tabIndex=0;});
})();
