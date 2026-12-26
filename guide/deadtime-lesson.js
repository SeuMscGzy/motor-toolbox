/* The trace, selected device and period average share the workbench's half-bridge model. */
const DeadtimeLesson = (() => {
  const X = time => 286 + (464-286)*time/DeadtimeModel.T;
  const pathNames = {QH:'上管 QH 沟道', QL:'下管 QL 沟道', DH:'上管二极管 DH 续流', DL:'下管二极管 DL 续流'};
  const printed = value => Number(value.toFixed(2)).toString().replace('-', '−');

  function wave(intervals, base, height=24) {
    const y = on => base - (on ? height : 0);
    const edges = [...new Set(intervals.flat())].sort((a,b)=>a-b);
    let d = 'M286 '+y(DeadtimeModel.state(intervals,0));
    for (const t of edges) if (t>0 && t<DeadtimeModel.T) {
      d += ' H'+X(t)+' V'+y(DeadtimeModel.state(intervals,t));
    }
    return d+' H464';
  }

  function mount(card, stop) {
    const get = key => card.querySelector('[data-leg-'+key+']');
    const set = (key,attribute,value) => get(key).setAttribute(attribute,value);
    const time = get('time'), direction = get('direction');
    let average=0,referenceMean;
    const change=document.createElement('div');
    change.className='leg-delta';change.hidden=true;
    change.setAttribute('role','status');
    change.title='A 点相对负母线的周期平均电压，与所存参照相比';
    change.innerHTML='<span>A 点均值</span><span></span><strong></strong>';
    card.querySelector('.reference-headings').after(change);
    function compareMean(){
      change.hidden=referenceMean===undefined;
      if(change.hidden)return;
      const delta=Number((average-referenceMean).toFixed(4));
      change.children[1].textContent=printed(referenceMean)+' → '+printed(average)+' V';
      change.children[2].textContent=delta===0?'同值':(delta>0?'+':'')+printed(delta)+' V';
    }
    function pin(enabled){
      referenceMean=enabled?average:undefined;
      compareMean();
    }
    const comparisons = [['pos',1,327],['neg',-1,359]];
    const voltageIntervals = phase=>phase.rows.filter(r=>r.actual).map(r=>[r.a,r.b]);
    const errorArea = (phase,y,h)=>phase.rows.filter(row=>row.actual!==row.ideal).map(row=>{
      const added=row.actual>row.ideal;
      return '<rect data-effect="'+(added?'added':'lost')+'" x="'+X(row.a)+'" y="'+y+'" width="'+(X(row.b)-X(row.a))+'" height="'+h+'" fill="'+(added?'#ffc986':'#ffab99')+'"/>';
    }).join('');
    let model;
    function seek(requested) {
      time.value = requested;
      const t = Number(time.value), sign = Number(direction.value);
      const {upper, lower, device, poleHigh} = DeadtimeModel.conduction(model,t,sign);
      const gap = model.off.find(([a,b])=>a<=t && t<b);
      set('active','visibility',gap?'visible':'hidden');
      if (gap) {
        set('active','x',X(gap[0]));
        set('active','width',X(gap[1])-X(gap[0]));
      }
      const diode = device[0]==='D', rail = device[1]==='H' ? 44 : 192, branch = diode ? 132 : 75;
      set('upper','d',upper ? 'M75 92V66' : 'M75 92l12 -25');
      set('lower','d',lower ? 'M75 168V141' : 'M75 168l12 -25');
      for (const id of ['dh','dl']) set(id,'stroke',device.toLowerCase()===id ? '#9be3ab' : '#94a9bf');
      // The arrow stays on the conductor, away from the switch/diode symbols.
      const towardTop = (sign>0)===(rail===192), y = rail===192 ? 180 : 55;
      set('chevron','d','M'+(branch-5)+' '+(y+(towardTop?3:-3))+' l5 '+(towardTop?-6:6)+' l5 '+(towardTop?6:-6));
      set('halo','cx',branch);
      const path=sign>0 ? 'M'+branch+' '+rail+' V117 H190' : 'M190 117 H'+branch+' V'+rail;
      for(const [key,s,base] of comparisons){
        const alt=DeadtimeModel.conduction(model,t,s);
        get('route-'+key).textContent=alt.device;
        get('level-'+key).textContent=(alt.poleHigh ? '48' : '0')+' V';
        set('point-'+key,'cx',X(t));
        set('point-'+key,'cy',base-(alt.poleHigh?16:0));
      }
      set('wire','d',path);
      set('flow','d',path);
      // Key the dashes to the probe too. Holds, manual scrubs and a frozen
      // reference must show exactly the same current markers at the same time.
      set('flow','stroke-dashoffset',(-t/7.5*(Math.abs(rail-117)+190-branch)%13).toFixed(2));
      set('live','cx',branch);
      set('live','cy',device[1]==='H'?79:154);
      // Three particles follow the signed path, including the return path
      // through a diode. Their spacing is symbolic, not a carrier velocity.
      const vertical=Math.abs(rail-117),horizontal=190-branch;
      const markers=Array.from(get('carriers').children);
      markers.forEach((dot,j)=>{
        const fraction=((t/7.5+j/markers.length)%1);
        const distance=(sign>0?fraction:1-fraction)*(vertical+horizontal);
        dot.setAttribute('cx',branch+Math.max(0,distance-vertical));
        dot.setAttribute('cy',rail+Math.sign(117-rail)*Math.min(vertical,distance));
        dot.setAttribute('opacity',Math.min(1,10*fraction,10*(1-fraction)));
      });
      set('device','x',branch-16);
      set('device','y',device[1]==='H'?63:138);
      const instant=gap?'双关断':(upper?'上管导通':'下管导通');
      get('instant').textContent=printed(t)+' µs · '+instant;
      for(const [id,y] of [['h',upper?38:62],['l',lower?87:111]]) {
        set('sample-'+id,'cx',X(t));
        set('sample-'+id,'cy',y);
      }
      set('cursor','d','M'+X(t)+' 24V182');
      set('sample','cx',X(t));
      set('sample','cy',poleHigh?135:159);
      get('branch').textContent=pathNames[device];
      get('voltage').textContent='A 点对负母线 '+(poleHigh ? 48 : 0)+' V';
      get('clock').textContent=printed(t)+' µs';
      time.setAttribute('aria-valuetext',printed(t)+' 微秒，'+instant+'，'+pathNames[device]+'，A 点 '+(poleHigh?48:0)+' 伏');
      // A time cursor changes the instantaneous path, never the period average.
      const ideal=DeadtimeModel.state(model.commandHigh,t);
      const effect=Boolean(ideal)===Boolean(poleHigh)?'此刻实际电压与理想命令一致。':
        (poleHigh?'此刻理想值为 0 V，多出的高电平会增加平均电压。':'此刻理想值为 48 V，缺少的高电平会降低平均电压。');
      const info=card.querySelector('[data-demo-note]');
      const next=instant+'，'+(sign>0?'电流流向绕组':'电流从绕组返回')+'，经过'+pathNames[device]+'。'+effect;
      if(info.textContent!==next)info.textContent=next;
    }
    function refresh() {
      const directionSign=Number(direction.value);
      const phase=DeadtimeModel.phaseModel(model,directionSign,48);
      set('trace-v','d',wave(voltageIntervals(phase),159));
      get('area').innerHTML=errorArea(phase,135,24);
      for(const [key,s,base] of comparisons){
        const alt=s===directionSign ? phase : DeadtimeModel.phaseModel(model,s,48);
        const color=alt.integral>0?'#ffc986':alt.integral<0?'#ffb1a2':'#dce9f8';
        set('highlight-'+key,'opacity',s===directionSign?1:0);
        set('wave-'+key,'d',wave(voltageIntervals(alt),base,16));
        set('ref-'+key,'d',wave(model.commandHigh,base,16));
        get('fill-'+key).innerHTML=errorArea(alt,base-16,16);
        get('voltsec-'+key).textContent=(alt.integral>0?'+':'')+printed(alt.integral)+' V·µs';
        set('voltsec-'+key,'fill',color);
      }
      average=model.duty*48+phase.delta;
      compareMean();
      get('mean').textContent='周期均值 '+printed(average)+' V';
      get('error').textContent='相对命令 '+(phase.delta>0?'+':'')+printed(phase.delta)+' V';
      seek(time.value);
    }
    function select(frame) {
      model=DeadtimeModel.build(frame.duty,frame.delay);
      set('command-h','d',wave(model.commandHigh,62));
      set('command-l','d',wave(model.commandLow,111));
      set('command-v','d',wave(model.commandHigh,159));
      set('trace-h','d',wave(model.high,62));
      set('trace-l','d',wave(model.low,111));
      get('gaps').innerHTML=model.off.map(([a,b])=>'<rect x="'+X(a)+'" y="28" width="'+(X(b)-X(a))+'" height="152"/>').join('');
      time.value=frame.probe;
      refresh();
    }
    time.addEventListener('input',()=>{stop();seek(time.value);});
    direction.addEventListener('change',()=>{stop();refresh();});
    return {select,seek,pin,get gaps(){return model.off;},get time(){return Number(time.value);},get end(){return Number(time.max);}};
  }
  return {mount};
})();
