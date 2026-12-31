/* Explicit, in-memory handoff between known instruments. No raw file, saved
   record, upload, or measurement value in URLs. A port belongs to one dataset.
   A different local file always starts a fresh handoff. */
(function(root,factory){
  const api=factory(()=>typeof module==='object'&&module.exports?require('./record-data.js'):root.MotorData,
    ()=>typeof module==='object'&&module.exports?require('./frequency-data.js'):root.MotorFrequencyTable);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.MotorRecordTransfer=api;
})(globalThis,function(getData,getTables){
  'use strict';
  const desks=Object.freeze({
    scope:['index','波形绘制','对齐事件，量取区间与时间差',2,1],
    sweep:['sweep-response','闭环扫频与带宽','从分段正弦或频响表读取增益与相位差',24,2],
    fft:['record-spectrum','傅里叶频谱','在稳态片段里识别频率分量',64,1],
    step:['step-response','阶跃响应','测量闭环响应或估算支路电阻、电感',4,2],
    phase:['phase-current','三相电流分析','检查静态零点、三相幅值及谐波相序',8,1],
    loop:['current-loop','电流跟踪与电压余量','核对跟踪与限幅、还原 dq 或测算角度时延',2,2],
    pwm:['pwm-timing','采样与 PWM 装载','检查采集是否越界、更新有无延后',2,2],
    compare:['run-compare','两次记录对比','用当前记录作 A，对齐另一次测量',2,1],
    order:['order-spectrum','转速阶次谱','结合轴角或转速定位同步分量',64,2],
  });
  // Explicit analysis mode selected in a capture sheet or a matching suggestion. Only internal
  // identifiers cross tabs. Never take a destination or script from a record.
  const modes={scope:['scope','fault','power','deadtime','levels','duty'],step:['step','rl','load'],pwm:['pwm','edges'],
    loop:['loop','angles','dq'],phase:['phase','zero','sequence'],order:['order','emf']};
  const allowedMode=(key,value)=>Object.hasOwn(modes,key)&&modes[key].includes(value);
  const readyType='motor-toolbox-record-ready';
  const valid=key=>Object.hasOwn(desks,key);
  const randomId=()=>Array.from(crypto.getRandomValues(new Uint32Array(4)),
    value=>value.toString(16).padStart(8,'0')).join('');
  const keys=new WeakMap();
  const idOf=data=>{
    if(!keys.has(data))keys.set(data,randomId());
    return keys.get(data);
  };
  function pack(data,source,sample=0,channel=0,range=null) {
    if(!data?.rows?.length)throw Error('请先载入一份记录。');
    return {data,source:String(source||'时序记录').slice(0,540),sample,channel,range,id:idOf(data)};
  }
  function check(key,names,count,sample,channel,range){
    if(!valid(key))throw Error('无法识别目标工作台。');
    const [,, ,minRows,minColumns]=desks[key],limits=getData().limits;
    if(!Array.isArray(names)||names.length<minColumns)throw Error('至少需要 '+minColumns+' 个信号通道。');

    if(names.length>limits.channels||new Set(names).size!==names.length ||
      names.some(s=>typeof s!=='string'||!s.trim()||s.length>80||/[\x00-\x1f\x7f]/.test(s)||s==='time_s'))
      throw Error('检查信号名及通道数。');
    if(count>limits.rows)throw Error('记录超过 '+limits.rows.toLocaleString('en-US')+' 点，请先缩小区间。');
    if(!Number.isInteger(count)||count<minRows)throw Error('记录至少需要 '+minRows+' 点。');
    if(!Number.isInteger(channel)||channel<0||channel>=names.length)throw Error('请先选择一个信号通道。');
    if(!Number.isInteger(sample)||sample<0||sample>=count)throw Error('游标不在记录内。');
    if(key==='phase'&&names.length<3){
      // A phasor needs all three axes. A smaller set can be sent only as
      // an explicit raw sensor or current/voltage measurement for calibration.
      const direct=names.some(name=>/^(?:raw|adc|i[abcuvw]raw|[abc]相(?:原始值|码值))/i.test(name.replace(/[_ ]/g,''))||
        ['A','mA','μA','kA','V','mV','μV','counts'].includes(getData().signalLabel(name).unit));
      if(!direct)throw Error('相量分析需要三路电流。静态标定需标明原始通道或电压、电流单位。');
      if((range?range.last-range.first+1:count)<16)throw Error('少于三路时仅能作静态校准，至少需要 16 点。');
    }
    if(range!=null){
      const {first,last}=range;
      if(!Number.isInteger(first)||!Number.isInteger(last)||first<0||last>=count||last<first)
        throw Error('选区超出记录。');
      const need=key==='step'&&first>0?3:minRows;
      if(last-first+1<need)throw Error('选区至少需要 '+need+' 点。');
    }
  }
  // Only a successful harmonic calculation can supply a frequency. Keep
  // these hints scoped to the FFT and phase desks, never as global settings.
  function tonesFor(key,tones,count){
    if(!tones||!['fft','phase'].includes(key)||count<3)return;
    const {frequency,order,abc,direction}=tones;
    if(!(frequency>0)||!Number.isFinite(frequency)||!Number.isInteger(order)||order<2||order>50)return;
    const hint={frequency,order};
    if(Array.isArray(abc)&&abc.length===3&&new Set(abc).size===3&&
       abc.every(i=>Number.isInteger(i)&&i>=0&&i<count)&&[1,-1].includes(direction)){
      hint.abc=abc.slice();hint.direction=direction;
    }
    return hint;
  }
  function encode(record,key){
    if(record.data?.domain==='frequency'){
      if(key!=='sweep'||!getTables())throw Error('频响表只可送至闭环扫频与带宽。');
      return {...getTables().toWire(record.data),source:record.source,id:record.id};
    }
    const {data:{rows,names},source,sample,channel,range,id}=record;
    check(key,names,rows.length,sample,channel,range);
    const width=names.length+1;
    const values=new Float64Array(rows.length*width);
    for(let i=0;i<rows.length;i++){
      if(rows[i].length!==width)throw Error('该记录的列数不一致。');
      values.set(rows[i],i*width);
    }
    const packet={values,names,source,sample,channel,range,id};
    const hint=tonesFor(key,record.tones,names.length);
    if(hint)packet.tones=hint;
    // No original header rows or file handles travel.
    if(allowedMode(key,record.operation))packet.operation=record.operation;
    if(key==='scope'&&record.pair)packet.pair=record.pair.slice();
    return packet;
  }
  function unpack(packet,key){
    if(packet.frequency!=null){
      const {source,id}=packet;
      if(key!=='sweep'||!getTables()||typeof source!=='string'||source.length>550||
         typeof id!=='string'||!/^[a-f0-9]{32}$/.test(id)||'names' in packet)throw Error('只接受发往闭环扫频工具的独立频响表。');
      const data=getTables().fromWire(packet);
      data.origin=source;
      keys.set(data,id);
      return {data,source,sample:0,channel:0,range:null};
    }
    const {values,names,source,sample,channel,range,id}=packet;
    if(typeof source!=='string'||source.length>550||typeof id!=='string'||!/^[a-f0-9]{32}$/.test(id)
      ||!(values instanceof Float64Array)||!Array.isArray(names))throw Error('记录格式有误。');
    const width=names.length+1, n=values.length/width;
    check(key,names,n,sample,channel,range);
    const rows=new Array(n);
    for(let i=0,k=0;i<n;++i){
      const row=rows[i]=new Array(width);
      for(let j=0;j<width;++j){
        const v=values[k++];
        if(!Number.isFinite(v)||Math.abs(v)>1e100)throw Error('非有限读数或数值超出范围。');
        row[j]=v;
      }
      if(i&&row[0]<=rows[i-1][0])throw Error('时间须严格递增。');
    }
    getData().stats(rows);
    const data={rows,names:[...names],origin:source};
    if(allowedMode(key,packet.operation))data.operation=packet.operation;
    const hint=tonesFor(key,packet.tones,names.length);
    if(hint)data.tones=hint;
    if(packet.pair!=null){
      const pair=packet.pair;
      if(key!=='scope'||!Array.isArray(pair)||pair.length!==2||!pair.includes(channel)||
         pair[0]===pair[1]||!Number.isInteger(pair[0])||!Number.isInteger(pair[1])||
         pair.some(i=>i<0||i>=names.length))throw Error('配对通道不在当前记录内。');
      data.pair=[pair[0],pair[1]];
    }
    keys.set(data,id);
    return {data,source,sample,channel,range:range?{first:range.first,last:range.last}:null};
  }

  function picker(opener,here,snapshot,launch,status,resultSnapshot) {
    if(!opener)return;
    opener.hidden=false;
    const dialog=document.createElement('dialog');
    dialog.className='transfer-dialog';
    dialog.setAttribute('aria-labelledby','transfer-title');
    dialog.innerHTML='<div class="transfer-top"><h2 id="transfer-title">用这份记录继续分析</h2>'+
      '<button type="button" aria-label="关闭工具列表" class="transfer-close">×</button></div>'+
      '<fieldset class="transfer-mode" hidden><legend>传递内容</legend>'+
      '<label><input type="radio" name="mt-payload" value="raw" checked>原始记录</label>'+
      '<label><input type="radio" name="mt-payload" value="derived">计算结果</label></fieldset>'+
      '<p class="transfer-record" aria-live="polite"></p><div class="transfer-list"></div>'+
      '<p class="transfer-local">记录仅在本机标签页间传递。原文件留在本机。</p>';
    document.body.append(dialog);
    const choice=dialog.querySelector('.transfer-mode');
    if(here==='sweep')choice.querySelector('[value=derived]').parentElement.lastChild.textContent='当前频点的拟合区间';
    const raw=choice.querySelector('[value=raw]'),derived=choice.querySelector('[value=derived]');
    const label=dialog.querySelector('.transfer-record'),list=dialog.querySelector('.transfer-list');
    dialog.querySelector('.transfer-close').onclick=()=>dialog.close();
    dialog.addEventListener('click',e=>{
      if(e.target!==dialog)return;
      const box=dialog.getBoundingClientRect();
      if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)dialog.close();
    });
    function render(r){
      const {names,rows}=r.data;
      const size=r.range?r.range.last-r.range.first+1:rows.length;
      label.textContent=r.source+'　·　'+names.length+' 路　·　'+
        (r.range?'选区 '+size.toLocaleString('en-US')+' / ':'')+rows.length.toLocaleString('en-US')+' 点';
      if(r.detached)label.textContent+='。默认通道为 '+names[r.channel]+'。';
      list.replaceChildren();
      for(const [key,desk] of Object.entries(desks)){
        if(key===here)continue;
        const action=document.createElement('button'),title=document.createElement('b'),info=document.createElement('span');
        action.type='button';action.dataset.recordTo=key;
        title.textContent=desk[1];info.textContent=desk[2];
        const hint=tonesFor(key,r.tones,names.length);
        if(hint)info.textContent='沿用 '+Number(hint.frequency.toPrecision(7))+' Hz 基波与 '+hint.order+' 次上限'+(hint.abc?'，保留三相列序':'');
        try{check(key,names,rows.length,r.sample,r.channel,r.range);}
        catch(error){action.disabled=true;info.textContent=error.message;}
        action.append(title,info);
        action.addEventListener('click',()=>{dialog.close();launch(key,r);});
        list.append(action);
      }
    }
    opener.onclick=()=>{
      try{
        const r=snapshot();
        if(!r)return;
        raw.checked=true;
        choice.hidden=!resultSnapshot;
        if(resultSnapshot){
          const metrics=resultSnapshot();
          if(here==='pwm')derived.parentElement.lastChild.textContent=
            document.getElementById('dr-mode')?.value==='edges'?'本周期及相邻边沿':'计算结果';
          choice.hidden=!metrics;
          choice.onchange=()=>render(derived.checked&&metrics?metrics:r);
        }
        render(r);
        dialog.showModal();
      }catch(e){status(e.message);}
    };
    dialog.addEventListener('close',()=>{
      choice.onchange=null;
      list.replaceChildren();
    });
    return ()=>{if(dialog.open)dialog.close();};
  }

  function connect({button, target, section, snapshot, receive, status, menu, here, resultSnapshot}) {
    const toolFor=url=>Object.keys(desks).find(k=>new URL(url,location.href).pathname.endsWith('/'+desks[k][0]+'.html'));
    const self=here||toolFor(location.href);
    if(!valid(self)&&self!=='catalog')return;
    const pending=new Map(),peers=new Map();
    const origin=location.protocol==='file:'?'null':location.origin;
    const destinationOrigin=origin==='null'?'*':origin;
    function disconnect(peer){
      if(!peer)return;
      clearTimeout(peer.timer);
      if(peers.get(peer.key)===peer)peers.delete(peer.key);
      peer.port.close();
    }
    function waitForRecord(peer){
      clearTimeout(peer.timer);
      peer.timer=setTimeout(()=>{
        disconnect(peer);
        status('另一工作台未响应。可再次打开，或手动选择原始 CSV。');
      },20000);
    }
    function register(peer,key,id){
      if(!valid(key)||key===self)throw Error('来源不在工具清单中。');
      if(peers.has(key)&&peers.get(key)!==peer)disconnect(peers.get(key));
      peer.key=key;peer.id=id;
      peers.set(key,peer);
    }
    function pair(other,port){
      const peer={other,port,timer:0};
      port.onmessage=event=>{
        const message=event.data;
        if(message?.type==='left'){disconnect(peer);return;}
        if(message?.type==='received'){
          clearTimeout(peer.timer);
          if(peer.detached)disconnect(peer);
          return;
        }
        if(message?.type!=='record')return;
        clearTimeout(peer.timer);
        try{
          const from=message.from;
          if((!valid(from)&&from!=='catalog')||from===self||(peer.key&&peer.key!==from)||self==='catalog')
            throw Error('无法识别记录来源。');
          if(message.record?.frequency!=null&&from!=='catalog')throw Error('频响表应从分析工具首页传递。');
          const {data,source,sample,channel,range}=unpack(message.record,self);
          // Loading a different local record always calls release(). A temporarily
          // invalid selection must not prevent a peer from restoring a valid one.
          if(peer.detached||(peer.id&&peer.id!==message.record.id))
            throw Error('此标签页已换用另一份记录，请重新传递。');
          if(from!=='catalog')delete data.operation;
          if(!((self==='fft'&&from==='phase')||(self==='phase'&&from==='fft')))delete data.tones;
          const separate=message.detached===true||from==='catalog';
          if(separate)peer.detached=true;
          else register(peer,from,message.record.id);
          receive(data,source,sample,channel,range,from,from==='catalog'?'分析工具首页':desks[from][1]);
          const url=new URL(location.href);
          url.hash=section;
          history.replaceState(null,'',url.href);
          const focus=({deadtime:'deadtime-check',levels:'deadtime-check',duty:'deadtime-check',power:'power-check'})[data.operation];
          document.getElementById(focus||section)?.scrollIntoView({block:'start'});
        }catch(error){
          status('未能接收记录。'+error.message);
          peer.port.postMessage({type:'left'});
          disconnect(peer);return;
        }
        port.postMessage({type:'received'});
        if(peer.detached)disconnect(peer);
      };
      return peer;
    }
    function send(peer,record){
      waitForRecord(peer);
      peer.port.postMessage({type:'record',record,from:self,detached:!!peer.detached},[record.values.buffer]);
    }
    window.addEventListener('message',event=>{
      const notice=event.data;
      if(event.origin!==origin||notice?.type!==readyType)return;
      const request=pending.get(notice.token),port=event.ports[0];
      if(!request||request.child!==event.source||!port)return;
      clearTimeout(request.timer);
      pending.delete(notice.token);
      const peer=pair(request.child,port);
      // A derived series must never replace the source if the other desk sends
      // its selection back. Comparison also has an independent second record.
      if(request.detached)peer.detached=true;
      else register(peer,request.key,request.record.id);
      send(peer,request.record);
    });
    let closePicker;
    function release(){
      closePicker?.();
      for(const request of pending.values())clearTimeout(request.timer);
      pending.clear();
      for(const peer of peers.values()){
        peer.port.postMessage({type:'left'});
        disconnect(peer);
      }
    }
    window.addEventListener('pagehide',release);
    function launch(key,selection){
      try{
        const r=selection||snapshot();
        if(!r||!valid(key)||key===self)return;
        const record=encode(r,key);
        const detached=!!r.detached||key==='compare'||self==='compare'||self==='catalog';
        const peer=!detached&&peers.get(key);
        if(peer&&peer.id===record.id&&!peer.other.closed){
          send(peer,record);
          peer.other.focus();
          return;
        }
        disconnect(peer);
        const token=randomId(),url=new URL((self==='catalog'?'../analysis/':'./')+desks[key][0]+'.html',location.href);
        url.hash='record-'+token;
        const child=window.open(url.href,'_blank');
        if(!child){status('浏览器阻止了新标签页。允许本次打开后再试，或在另一工作台手动选择原始 CSV。');return;}
        const timer=setTimeout(()=>{
          pending.delete(token);
          status('新工作台未接收记录。可重试，或在另一工作台手动打开原始 CSV。');
        },20000);
        pending.set(token,{child,record,key,timer,detached});
      }catch(error){status(error.message);}
    }
    button?.addEventListener('click',()=>launch(toolFor(target)));
    closePicker=picker(menu||document.querySelector('[data-record-switch]'),self,snapshot,launch,status,resultSnapshot);
    const match=/^#record-([a-f0-9]{32})$/.exec(location.hash);
    if(match&&window.opener&&self!=='catalog'){
      const channel=new MessageChannel();
      waitForRecord(pair(window.opener,channel.port1));
      // Only the initiating page has this token, child reference and pending action.
      window.opener.postMessage({type:readyType,token:match[1]},destinationOrigin,[channel.port2]);
      window.opener=null;
    }
    return {release,launch};
  }
  return {connect,pack,check,encode,unpack,desks};
});
