/* Cross-probe the fault log and the original traces. Raw status, a latched
   register and a trigger often describe three different things. */
(function(root){
  'use strict';
  const core=root.MotorFaultWord;
  const el=(tag,label)=>{const q=document.createElement(tag);q.textContent=label;return q;};
  const $=id=>document.getElementById('word-'+id);
  function create(api){
    const perPage=3,bankSize=4;
    let data,op=null,zero=0,custom=false,chosen=-1,page=0,bank=0;
    const open=()=>!$('panel').hidden;
    const note=(msg,warn=false)=>{
      $('note').textContent=msg;$('note').classList.toggle('error',warn);
    };
    const time=i=>api.time(data.rows[i][0],true);
    const rel=i=>{
      const dt=data.rows[i][0]-data.rows[zero][0];
      return (dt>0?'+':'')+api.duration(dt);
    };
    const group=()=>op.used.slice(bank,bank+bankSize);
    function mark(){
      for(const b of $('list').querySelectorAll('button'))b.setAttribute('aria-pressed',String(Number(b.dataset.index)===chosen));
    }
    function readout(){
      const first=op.firstSet>=0?'首次新置位':op.count?'首次变化':'起点';
      $('origin').textContent=(custom?'游标基准':first)+' '+time(zero);
      $('zero').textContent=custom?'恢复基准':'以游标为零';
      $('zero').title=custom?'回到'+first:'以当前活动游标的时间作为零点';
      $('list').replaceChildren();
      if(!op.count){
        $('list').append(el('p','整段记录保持 '+op.fmt(op.initial)+'，未出现新的变化。'));
      }
      for(const i of op.changes.subarray(page*perPage,(page+1)*perPage)){
        const entry=op.point(i),b=document.createElement('button');
        b.type='button';b.dataset.index=i;
        const a=el('b',rel(i)),s=el('span',op.fmt(entry.prev)+' → '+op.fmt(entry.value));
        const description=core.description(entry,op);
        const line=el('span',description);
        line.className='word-edges';b.append(a,s,line);
        b.title=time(i)+'，'+s.textContent+'，'+description;
        b.addEventListener('click',()=>{
          chosen=i;
          if(op.byBit&&op.used.length>bankSize){
            const mask=entry.set|entry.clear;
            if(group().every(n=>!((mask>>>n)&1))){
              bank=bankSize*Math.floor(op.used.findIndex(n=>(mask>>>n)&1)/bankSize);
              showBank();
            }
          }
          select();
        });
        $('list').append(b);
      }
      const pages=Math.ceil(op.count/perPage);
      $('pages').hidden=pages<2;
      $('page').textContent=(page+1)+' / '+pages;
      $('back').disabled=page<=0;$('next').disabled=page>=pages-1;
      mark();
    }
    function showBank(){
      $('bank').hidden=!op.byBit||op.used.length<=bankSize;
      $('bank').querySelector('span').textContent='当前位号 '+group().join('、');
    }
    function select(){
      mark();
      const point=op.point(chosen);
      const message=op.count?'已定位 '+time(chosen)+'。':'';
      note(message+((point.set&&point.clear||core.bits(point.set|point.clear).length>1)?'同一点记录到多个变化，无法判断点内先后。':
        op.byBit?'位号从 0 起。按原设备定义核对各位，亮带表示置位。':'只按编号变化定位，含义以设备的状态表为准。'));
      api.select(op.col,chosen);
    }
    function analyze(){
      op=null;chosen=-1;bank=page=0;custom=false;
      $('output').hidden=true;
      $('summary').classList.remove('error');
      const col=Number($('channel').value);
      if(col<0){
        $('summary').textContent='选择要对照的状态列。多个独立标志放在同一个字里时选“无符号位图”，设备输出单个编号时选“状态编号”。可先试用“故障录波”样例。';
        api.redraw();return;
      }
      try{op=core.decode(data,col,$('mode').value);}
      catch(e){
        $('summary').textContent=e.message;
        $('summary').classList.add('error');api.redraw();return;
      }
      chosen=zero=op.first;
      page=Math.max(0,Math.floor(op.locate(zero)/perPage));
      const initial=core.description(op.point(0),op);
      $('summary').textContent=op.count.toLocaleString('en-US')+' 次变化。'+(op.byBit?
        op.initial?initial+'，起始时刻未知。':'起点无置位，同一采样点的变化并列。':
        '起点编号为 '+op.initial+'，按采样时间列出变化。');
      $('zoom').disabled=!op.count;
      $('output').hidden=false;showBank();readout();
      if(op.initial&&op.count){
        api.select(op.col,0);
        note('游标在起点，三角标出'+(op.firstSet>=0?'首次新置位':'首次变化')+'。点选一行可定位游标。');
      }else select();
    }
    function autoMode(){
      const id=Number($('channel').value);
      $('mode').value=id<0?'unsigned':core.identify(data.names[id]).mode;
      $('mode').disabled=id<0;
    }
    function reset(source){
      data=source;op=null;chosen=-1;
      $('list').replaceChildren();
      $('output').hidden=true;
      $('summary').textContent='';
      $('channel').replaceChildren(new Option('请选择','-1'),...data.names.map((n,i)=>new Option(n,String(i))));
      const i=core.preferred(data.names);
      $('channel').value=String(i);
      $('span').value=1;autoMode();
      return i;
    }
    $('channel').onchange=()=>{autoMode();analyze();};
    $('mode').onchange=analyze;
    $('zero').onclick=()=>{
      custom=!custom;zero=custom?api.index():op.first;
      readout();note('各行时间均相对 '+time(zero)+'。原文件的时刻不变。');
    };
    $('more').onclick=()=>{
      bank=bank+bankSize>=op.used.length?0:bank+bankSize;
      showBank();api.redraw();
    };
    $('back').onclick=()=>{if(page>0){page--;readout();}};
    $('next').onclick=()=>{if((page+1)*perPage<op.count){page++;readout();}};
    $('zoom').onclick=()=>{
      try{
        const pad=$('span').valueAsNumber/1000;
        const z=root.MotorScope.interval(data.rows,chosen,pad,pad);
        api.zoom(op.col,z.first,z.last);
        note('以 '+time(chosen)+' 为中心，框选 '+(z.last-z.first+1)+' 点。'+(z.clipped?'已截到记录边界。':'')+'三角标记保持在变化点。');
      }catch(e){note(e.message,true);}
    };
    $('save').onclick=()=>{
      const text=core.csv(data,op,zero,api.live());
      api.download(new Blob(['\ufeff',...text],{type:'text/csv;charset=utf-8'}),'text/csv;charset=utf-8','motor-status-events.csv');
      note('已导出起点及 '+op.count.toLocaleString('en-US')+' 次变化，保留变化前后的时刻与已勾选通道的原值。');
    };

    function track(i){
      return open()&&op&&op.col===i;
    }
    function raster(i){
      return track(i)&&op.byBit&&op.used.length>0;
    }
    function lanes({first,last,x,top,bottom,left,right,label,color}){
      const bits=group(),pitch=(bottom-top-20)/bits.length;
      const timeX=k=>x(data.rows[k][0]);
      const out=['<rect x="'+left+'" y="'+top+'" width="'+(right-left)+'" height="19" fill="#173943"/>',
        '<text x="'+(left+7)+'" y="'+(top+14)+'" fill="'+color+'" font-size="13" font-weight="600">'+label+' · 位状态</text>'];
      for(const [j,bit] of bits.entries()){
        const y=top+21+j*pitch+(pitch-Math.min(24,pitch-4))/2,h=Math.min(24,pitch-4);
        out.push('<text x="'+(left-10)+'" y="'+(y+h/2+4)+'" fill="#d5e9e8" text-anchor="end" font-size="13">位 '+bit+'</text>',
          '<rect x="'+left+'" y="'+y+'" width="'+(right-left)+'" height="'+h+'" rx="2" fill="#244651"/>');
        const bars=core.intervals(op,bit,first,last,timeX);
        const path=bars.map(([a,b])=>'M'+a.toFixed(2)+' '+y.toFixed(2)+'H'+b.toFixed(2)+'v'+h.toFixed(2)+'H'+a.toFixed(2)+'Z').join('');
        if(path)out.push('<path data-fault-bit="'+bit+'" d="'+path+'" fill="'+color+'"/>');
        out.push('<circle data-cursor-bit="'+bit+'" cy="'+(y+h/2)+'" r="4.6" fill="#fff4be" stroke="#112c36" stroke-width="1.5" visibility="hidden"/>');
      }
      return out.join('');
    }
    function probe(k,x,svg){
      for(const dot of svg.querySelectorAll('[data-cursor-bit]')){
        dot.setAttribute('cx',x);
        dot.setAttribute('visibility',((op.word(k)>>>Number(dot.dataset.cursorBit))&1)?'visible':'hidden');
      }
    }
    return {reset,open,analyze,track,raster,lanes,probe,
      value:(i,k)=>track(i)?op.fmt(op.word(k)):null,
      marker:()=>open()&&op?.count?chosen:-1};
  }
  root.MotorFaultPanel={create};
})(globalThis);