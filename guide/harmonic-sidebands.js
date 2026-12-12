/* Independent calculators; educational line locations, not an amplitude or fault detector. */
(function(root,factory){
  const api=factory();
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  if(root.document) root.addEventListener('DOMContentLoaded',()=>api.mount(root.document),{once:true});
})(globalThis,function(){
  'use strict';
  function model(mains,p,slip,rollerRatio,balls=8,angle=0){
    const fm=(1-slip)*mains/p, r=rollerRatio*Math.cos(Math.PI*angle/180);
    return {rpm:60*fm,fm,low:mains*(1-2*slip),high:mains*(1+2*slip),
      bpfo:balls/2*(1-r)*fm,bpfi:balls/2*(1+r)*fm,
      ftf:(1-r)*fm/2,bsf:(1-r*r)*fm/(2*rollerRatio)};
  }
  function mount(doc){
    const q=(id)=>doc.getElementById('sb-'+id), section=q('lab');
    if(!section)return;
    const fmt=(v,d=2)=>v.toLocaleString('zh-CN',{maximumFractionDigits:d});
    function addSvg(svg,contents){
      const g=doc.createElementNS('http://www.w3.org/2000/svg','g');
      g.innerHTML=contents;
      const old=svg.querySelector('g');
      if(old)old.replaceWith(g);else svg.append(g);
    }
    const text=(x,y,value,anchor='middle')=>'<text style="text-anchor:'+anchor+'" x="'+x+'" y="'+y+'">'+value+'</text>';
    function render(){
      const f=+q('supply').value,p=+q('p').value,s=+q('slip').value/100,ratio=+q('ratio').value,b=+q('balls').value,beta=+q('beta').value;
      const a=model(f,p,s,ratio,b,beta);
      const lo=f*.7,hi=f*1.3, at=n=>50+500*(n-lo)/(hi-lo);
      const x0=at(f), x1=at(a.low),x2=at(a.high), close=Math.abs(x2-x1)<93;
      q('slip-value').textContent=fmt(s*100)+'%';q('ratio-value').textContent=fmt(ratio);q('beta-value').textContent=fmt(beta)+'°';
      q('rpm').textContent=fmt(a.rpm)+' rpm · '+fmt(a.fm)+' Hz';
      q('positions').textContent=fmt(a.low)+' / '+fmt(a.high)+' Hz';
      q('bearing').textContent=fmt(a.bpfo)+' / '+fmt(a.bpfi)+' Hz';
      q('cage').textContent=fmt(a.ftf)+' / '+fmt(a.bsf)+' Hz';
      addSvg(q('plot'),'<path class="sb-axis" d="M50 91H550"/>'+
        [lo,f,hi].map(k=>'<path class="sb-tick" d="M'+at(k)+' 90v9"/>'+text(at(k),117,fmt(k)+' Hz')).join('')+
        '<path class="sb-base" d="M'+x0+' 90V25"/>'+
        (s===0 ? text(x0,17,'与基波同频') : '<path class="sb-side" d="M'+x1+' 90V48M'+x2+' 90V48"/>'+
        (close?text(x0,145,'两侧靠近基波；先检查频率分辨率'):text(x1,39,fmt(a.low))+text(x2,39,fmt(a.high)))));
      const freqs=[['FTF',a.ftf],['BSF',a.bsf],['BPFO',a.bpfo],['BPFI',a.bpfi]];
      const max=Math.ceil(Math.max(...freqs.map(row=>row[1]))/20)*20;
      const x=n=>55+484*n/max;
      const draw=freqs.map(([name,freq],i)=>{
        const y=21+i*29,xp=x(freq);
        return '<path class="sb-bearing-grid" d="M55 '+y+'H539"/>'+
          '<path class="'+(i%2?'sb-side':'sb-base')+'" d="M55 '+y+'H'+xp+'"/>'+
          '<circle cx="'+xp+'" cy="'+y+'" r="4" fill="#eaf6fa"/>'+text(49,y+4,name,'end')+
          text(xp>433?xp-8:xp+8,y-6,fmt(freq)+' Hz',xp>433?'end':'start');
      }).join('');
      addSvg(q('bearing-plot'),draw+'<path class="sb-axis" d="M55 119H539"/>'+text(55,137,'0 Hz')+text(539,137,fmt(max)+' Hz'));
    }
    for(const id of ['slip','supply','p','ratio','balls','beta'])q(id).addEventListener('input',render);
    render();
  }
  return {model,mount};
});
