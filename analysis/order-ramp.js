(() => {
  'use strict';
  const $=id=>document.getElementById('or-'+id), fmt=(x,n=2)=>Number(x.toFixed(n)).toString();
  const X=61,Y=18,W=516,H=165;
  function scaffold(xmax,ymax,unit){
    const items=[];
    for(let i=0;i<=4;i++){
      const x=X+i*W/4,y=Y+i*H/4;
      items.push('<path class="or-svg-grid" d="M'+x+' '+Y+'v'+H+'M'+X+' '+y+'h'+W+'"/>');
      items.push('<text class="or-svg-axis" x="'+x+'" y="208" text-anchor="middle">'+fmt(i*xmax/4,2)+'</text>');
      items.push('<text class="or-svg-axis" x="'+(X-8)+'" y="'+(y+4)+'" text-anchor="end">'+fmt(ymax*(1-i/4),2)+'</text>');
    }
    return items.join('')+'<title>'+unit+'</title>';
  }
  const XY=(x,y,xmax,ymax)=>[X+x*W/xmax,Y+H-y*H/ymax];
  const path=(pairs,cls,xmax,ymax)=>'<path class="or-svg-'+cls+'" d="'+pairs.map(([x,y],i)=>(i?'L':'M')+XY(x,y,xmax,ymax).map(v=>v.toFixed(1)).join(' ')).join('')+'"/>';
  let model; let frame=0, last=0;
  const playing=()=>$('play').getAttribute('aria-pressed')==='true';
  function stop(){
    if(frame)cancelAnimationFrame(frame);frame=0;last=0;
    $('play').setAttribute('aria-pressed','false');$('play').textContent='播放轨迹';
  }
  function updateCursor(){
    const t=+$('time').value/1000,a=model.at(t),z=model.at(1),s=model.at(0);
    const ymax=Math.ceil(Math.max(z.hzRot,a.hzFixed)*1.11/20)*20;
    const [x,y]=XY(t,0,1,ymax);
    $('track').innerHTML=scaffold(1,ymax,'横轴时间，单位秒；纵轴频率，单位 Hz')+
      path([[0,s.hzRot],[1,z.hzRot]],'rot',1,ymax)+path([[0,a.hzFixed],[1,a.hzFixed]],'fixed',1,ymax)+
      '<path class="or-svg-marker" d="M'+x+' '+Y+'V'+y+'"/>';
    $('time').setAttribute('aria-valuetext',fmt(t,3)+' 秒，'+fmt(a.rpm,0)+' rpm');
    $('cursor').textContent=fmt(t,3)+' s · '+fmt(a.rpm,0)+' rpm ｜ 随轴：'+fmt(a.hzRot)+' Hz / '+fmt(a.orderRot)+' 阶 ｜ 固定：'+fmt(a.hzFixed)+' Hz / '+fmt(a.orderFixed)+' 阶';
  }
  function drawSpectra(){
    const mix=$('mix').checked, ext=model.at(1), start=model.at(0);
    const maxHz=Math.ceil(Math.max(ext.hzRot,ext.hzFixed)*1.2/20)*20;
    const maxOrd=Math.ceil(Math.max(ext.orderRot,start.orderFixed)*1.2);
    const groups=[['hz',maxHz,model.time,model.mixedTime,'时间频率，单位 Hz'],['order',maxOrd,model.angle,model.mixedAngle,'机械阶次，单位为每转周期数']];
    for(const [id,xmax,individual,sum,unit] of groups){
      const plotted=mix?[[sum,'mixed']]:[[individual[0],'rot'],[individual[1],'fixed']];
      // Use a common fixed amplitude scale, so toggling the view never creates a false gain.
      const yMax=2;
      $(id).innerHTML=scaffold(xmax,yMax,unit+'；纵轴：单边峰值幅度，归一化单位')+
        plotted.map(([s,k])=>path(s.bins.filter(b=>b.frequency<=xmax).map(b=>[b.frequency,b.amplitude]),k,xmax,yMax)).join('');
    }
    const dominant=(s,label)=>fmt(s.peaks[0].frequency)+' '+label;
    $('result').textContent=$('motion').value==='steady'?
      '稳速：两成分的频率相同，阶次也相同。切回升速才有区别；叠加结果还取决于相位，不能把两个峰值直接相加。':
      '升速：随轴分量的角度域主峰为机械 '+dominant(model.angle[0],'阶')+'（电气 '+fmt(model.c.order/model.p)+' 阶）；固定分量的时间域主峰为 '+dominant(model.time[1],'Hz')+'。数据提示关联的时钟，不能仅凭峰值识别故障。';
  }
  function reload(){stop();model=OrderRamp.run($('case').value,$('motion').value==='ramp');updateCursor();drawSpectra();}
  function animate(t){
    if(!playing())return;
    if(!last)last=t;
    const v=+$('time').value,delta=Math.floor((t-last)/12)*5;
    if(delta){last=t;$('time').value=(v+delta)%1005;updateCursor();}
    frame=requestAnimationFrame(animate);
  }
  $('case').addEventListener('change',reload);$('motion').addEventListener('change',reload);
  $('mix').addEventListener('change',drawSpectra);$('time').addEventListener('input',updateCursor);
  $('play').addEventListener('click',()=>{
    if(playing())stop();
    else{$('play').setAttribute('aria-pressed','true');$('play').textContent='暂停轨迹';frame=requestAnimationFrame(animate);}
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  reload();
})();
