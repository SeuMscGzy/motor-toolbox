/* Signed energy at the selected DC boundary, independent of waveform zoom. */
(function(root){
  'use strict';
  const get=id=>document.getElementById('pw-'+id);
  const panel=document.getElementById('power-check');
  const plot=DrivePlot.create(get('plot'));
  const text=(id,value)=>{get(id).textContent=value;};
  const colKeys=['v','i','t','n'];
  const col=k=>Number(get(k).value);
  const fmt=(x,n=5)=>Number(x.toPrecision(n)).toString();
  const signed=x=>(x>0?'+':'')+fmt(x);
  const select=k=>get(k).selectedOptions[0]?.textContent;
  const clock=t=>fmt(t,12)+' s';
  const isDemo=k=>k==='power'||k==='gentle';
  let data,kind,api,interval=null,result=null;
  function clear(message='',problem=false){
    get('out').hidden=true;
    text('status',message);
    get('status').classList.toggle('error',problem);
    text('info','选择记录中的电压、电流与测量方向');
    plot.clear();
    result=null;
  }
  function labels(){
    let guess=false;
    for(const key of colKeys){
      const i=col(key);
      if(i<0)continue;
      const c=DriveCore.describe(data.names[i]);
      if(!c.unit&&!(key==='n'&&c.id==='rpm'))guess=true;
    }
    get('units-box').hidden=!guess;
    get('direction').disabled=col('i')<0;
    get('torqueSign').disabled=col('t')<0;
    get('cap').disabled=get('site').value!=='bus';
  }
  function showRange(){
    if(!data)return;
    const ab=api.selectedRange();
    get('range').disabled=!ab||ab.first===ab.last;
    get('reset').hidden=!interval;
    const {first=0,last=data.rows.length-1}=interval||{};
    text('span',(interval?'已固定 A、B 区间':'整份记录')+'　'+clock(data.rows[first][0])+' 至 '+clock(data.rows[last][0])+'　'+(last-first+1).toLocaleString('en-US')+' 点');
  }
  function apply(win){
    interval=win;
    showRange();measure();
  }
  function measure(){
    if(!data||!panel.open)return;
    clear();
    try{
      const cap=get('cap');
      if(!cap.disabled&&cap.validity.badInput)throw Error('请核对电容值，单位为 µF。');
      const opts={...Object.fromEntries(colKeys.map(key=>[key,col(key)])),...interval,
        units:get('units').checked,direction:col('direction'),torqueSign:col('torqueSign'),
        cap:!cap.disabled&&cap.value!==''?cap.valueAsNumber:null};
      result=MotorPower.analyze(data,opts);
      const {fields,rows,index,peak,peakAt,dc,shaft,delta,peakEnergy}=result;
      const incoming=opts.direction===1?'流入为正':'流出为正';
      const labels=[select('site'),select('v')];
      if(dc)labels.push(select('i')+'（'+incoming+'）');
      if(shaft)labels.push(select('t')+'（'+select('torqueSign')+'）',select('n'));
      if(delta!==null)labels.push('C = '+fmt(opts.cap)+' µF');
      text('info',labels.join('  ·  '));
      const stats=get('values');stats.replaceChildren();
      function metric(name,value,accent=false){
        const cell=document.createElement('div'),label=document.createElement('span'),val=document.createElement('strong');
        label.textContent=name;val.textContent=value;
        if(accent)cell.className='pw-highlight';
        cell.append(label,val);stats.append(cell);
      }
      if(dc){
        metric('取电量',fmt(dc.input)+' J');
        metric('回馈量',fmt(dc.returned)+' J',true);
        metric('净取电量',signed(dc.net)+' J');
        metric('直流平均功率',signed(dc.average)+' W');
      }
      metric('最高电压',fmt(peak)+' V');
      if(shaft)metric('轴端净输出功',signed(shaft.work)+' J');
      else if(dc)metric('起止电压差',signed(result.final-result.initial)+' V');
      if(delta!==null){
        metric('电容储能变化',signed(delta)+' J',!dc);
        metric('电容储能最大增量',fmt(peakEnergy)+' J');
      }
      if(dc&&delta===null){
        metric('负功率持续时间',fmt(dc.negativeTime)+' s');
        metric('最大回馈功率',fmt(Math.max(0,-dc.min))+' W');
      }
      const same=fmt(result.initial)===fmt(result.final);
      const endpoints=same?'起止电压均为 '+fmt(result.initial)+' V':'电压从 '+fmt(result.initial)+' V 变到 '+fmt(result.final)+' V';
      const narrative=[endpoints+'，峰值在 '+clock(rows[peakAt][0])+'。'];
      if(dc){
        narrative.push(dc.min<0?'阴影标出直流功率为负的采样段，回馈功率在 '+clock(rows[dc.minAt][0])+' 达到 '+fmt(-dc.min)+' W。':'所选时段内没有测到负的直流功率。');
        if(isDemo(kind)&&!interval&&opts.direction===1&&opts.v===0&&opts.i===1&&get('site').value==='bus'){
          const alt=DriveTraces.busEnergy(kind==='power'?'--gentle':'--csv');
          const other=MotorPower.analyze(alt,{v:0,i:1,direction:1}).dc;
          const [fast,slow]=kind==='power'?[dc,other]:[other,dc];
          narrative.push('同样从 1 800 rpm 停到零，减速时间由 0.6 s 延至 2.2 s，回馈量由 '+fmt(fast.returned,4)+' J 降至 '+fmt(slow.returned,4)+' J。缓减速时，负载摩擦与驱动损耗消耗了更多能量。');
        }
      }else narrative.push('缺少直流端电流，只能估算电容储能的变化，不能据此确定回馈量。');
      text('summary',narrative.join(''));
      const remarks=[];
      if(result.irregular)remarks.push('采样间隔相差超过 5%，已按真实时间差积分。');
      if(fields.guessed.length)remarks.push('无单位列按表单中的单位计算。');
      if(dc)remarks.push('回馈量只表示穿过该测点、流向电源侧的能量。电流零漂、通道延迟和降采样都会影响积分。');
      if(shaft)remarks.push('升降速时转子储能也在变化，不能把两端功率差直接视为损耗。');
      text('warning',remarks.join(''));
      const tracks=[];
      const line=(name,key,i=0)=>({name,col:index[key],color:DrivePlot.colors[i]});
      const powers=[],energies=[];
      if(dc){
        powers.push(line('直流端','dc_W'));energies.push(line('净取电','net_J'),line('累计回馈','return_J',1));
      }
      if(shaft)powers.push(line('机械轴','shaft_W',1));
      if(delta!==null)energies.push(line('电容增量','cap_delta_J',2));
      const zero=[{y:0,color:'#9cb1b4'}];
      tracks.push({name:'测点电压',unit:'V',lines:[line('直流端','terminal_V',2)]});
      if(powers.length)tracks.push({name:'瞬时功率',unit:'W',lines:powers,levels:zero});
      tracks.push({name:'累计能量',unit:'J',lines:energies,levels:zero});
      const bands=dc?DriveCore.stretches(rows,r=>r[index.dc_W]<0).items:[];
      const cursor=dc&&dc.min<0?dc.minAt:peakAt;
      text('extreme',dc&&dc.min<0?'定位回馈峰值':'定位电压峰值');
      get('extreme').onclick=()=>plot.jump(cursor);
      get('config').open=false;get('out').hidden=false;
      plot.show({rows,tracks,bands,initial:cursor});
    }catch(e){
      clear(e.message,true);get('config').open=true;
    }
  }
  get('config').addEventListener('input',e=>{
    if(colKeys.includes(e.target.id.slice(3)))get('units').checked=false;
    labels();
    clear('设置已更改，请核对后重新计算。');
  });
  get('calc').onclick=measure;
  get('raw').onclick=()=>{
    const head=document.querySelector('.console-controls');
    head.scrollIntoView({block:'center',behavior:'instant'});
    document.getElementById('csv').focus({preventScroll:true});
  };
  get('range').onclick=()=>apply(api.selectedRange());
  get('reset').onclick=()=>apply(null);
  get('other').onclick=()=>{
    const preset=document.getElementById('preset');
    if(!isDemo(kind))return;
    preset.value=kind==='power'?'gentle':'power';
    preset.dispatchEvent(new Event('change',{bubbles:true}));
    panel.scrollIntoView({block:'start',behavior:'instant'});
  };
  get('export').onclick=()=>{
    if(!result)return;
    api.download('\ufeff'+MotorData.csv(result),'text/csv;charset=utf-8','motor-bus-energy.csv');
  };
  panel.addEventListener('toggle',()=>{
    if(!data||!panel.open)return;
    if(!result&&isDemo(kind)&&!get('status').textContent)measure();
    else if(result)plot.jump(plot.index);
  });
  function setRecord(d,k,hooks){
    data=d;kind=k;api=hooks;interval=null;clear();
    const match=DriveCore.powerSignals(data.names);
    const demo=isDemo(kind);
    for(const key of colKeys){
      const items=d.names.map((label,column)=>new Option(label,String(column)));
      get(key).replaceChildren(new Option('未选取','-1'),...items);
      get(key).value=String((key==='t'||key==='n')&&!match.shaft?-1:match[key]);
    }
    get('direction').value=demo?'1':'';
    get('site').value=demo||match.v>=0&&!/电源|supply/i.test(data.names[match.v])?'bus':'other';
    get('torqueSign').value='1';
    get('cap').value='';get('units').checked=false;
    get('config').open=!demo;
    get('other').hidden=!demo;
    text('other',kind==='power'?'改用 2.2 s 减速':'改用 0.6 s 减速');
    if(demo||!k&&(match.found||location.hash==='#power-check'))panel.open=true;
    else panel.open=false;
    labels();showRange();
    if(demo)measure();
  }
  root.PowerPanel={setRecord,showRange};
})(globalThis);
