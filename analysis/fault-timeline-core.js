/* Read a status word at the recorded instants, without inferring an event
   time between samples. One row per change, including simultaneous edges. */
(function(root,factory){
  const server=typeof module==='object'&&module.exports;
  const api=factory(server?require('./drive-core.js'):root.DriveCore);
  if(server)module.exports=api;else root.MotorFaultWord=api;
})(globalThis,function(core){
  const {io}=core;
  'use strict';
  const fail=t=>{throw Error(t);};
  const asHex=v=>'0x'+(v>>>0).toString(16).toUpperCase().padStart(2,'0');
  function bits(mask){
    const result=[];
    for(let i=0;i<32;i++)if((mask>>>i)&1)result.push(i);
    return result;
  }
  const {wordColumn:preferred,wordType:identify}=core;
  function decode(data,col,mode='unsigned'){
    const {names,rows}=data;
    if(!Number.isInteger(col)||col<0||col>=names.length)fail('请选择故障字或状态编号列。');
    if(!(rows.length>1))fail('至少需要两个采样点。');
    const byBit=mode!=='code';
    const limits={unsigned:[0,4294967295],i16:[-32768,32767],i32:[-2147483648,2147483647],code:[-2147483648,4294967295]};
    if(!Object.hasOwn(limits,mode))fail('请选择信号编码。');
    const [min,max]=limits[mode];
    const word=i=>{
      const value=rows[i][col+1];
      if(!Number.isInteger(value)||value<min||value>max)fail('第 '+(i+1)+' 点为 '+value+'。当前读法需要 '+min+' 到 '+max+' 的整数，请核对列和编码。');
      return !byBit?value:mode==='i16'?value&65535:value>>>0;
    };
    const events=new Uint32Array(rows.length);
    let count=0,firstSet=-1;
    const initial=word(0);
    let before=initial,used=byBit?initial:0;
    for(let i=1;i<rows.length;i++){
      const next=word(i);
      if(next!==before){
        events[count++]=i;
        if(byBit){
          used|=next;
          if(firstSet<0&&(next&~before))firstSet=i;
        }
      }
      before=next;
    }
    const changes=events.subarray(0,count);
    const first=firstSet>=0?firstSet:count?events[0]:0;
    function point(i){
      if(!Number.isInteger(i)||i<0||i>=rows.length)fail('所选时刻不在记录内。');
      const v=word(i),prev=i?word(i-1):null;
      const set=byBit&&i?(v&~prev)>>>0:0,clear=byBit&&i?(prev&~v)>>>0:0;
      return {i,time:rows[i][0],prev,value:v,set,clear};
    }
    function locate(i){
      // Last observed change at or before i. No future value is interpolated.
      let a=0,b=count;
      while(a<b){const m=(a+b)>>>1;if(changes[m]>i)b=m;else a=m+1;}
      return a-1;
    }
    const fmt=byBit?asHex:String;
    return {col,mode,initial,byBit,used:bits(used),changes,count,first,firstSet,locate,point,fmt,word};
  }
  function description(v,op){
    if(!op.byBit)return v.i?'编号变化':'记录起点';
    if(!v.i)return v.value?'起点时位 '+bits(v.value).join('、')+' 已置位':'起点无置位';
    const words=[];
    if(v.set)words.push('位 '+bits(v.set).join('、')+' 置位');
    if(v.clear)words.push('位 '+bits(v.clear).join('、')+' 清零');
    return words.join('　')||'保持';
  }
  function intervals(op,bit,first,last,x){
    if(!op.byBit||bit<0||bit>31||!Number.isInteger(bit))fail('请核对位号。');
    // Subpixel pulses remain visible. Only rendering coalesces adjacent
    // intervals. Queries and exports address the original timestamps.
    const bars=[];
    let start=(op.word(first)>>>bit)&1?x(first):null;
    function stop(at){
      let end=x(at);
      if(end-start<1){
        if(at===last)start=Math.max(x(first),end-1);
        else end=Math.min(x(last),start+1);
      }
      const tail=bars.at(-1);
      if(tail&&start-tail[1]<.2)tail[1]=end;
      else bars.push([start,end]);
      start=null;
    }
    for(let j=op.locate(first)+1;j<op.count;j++){
      const i=op.changes[j];if(i>last)break;
      const v=op.word(i);
      if((v>>>bit)&1){if(start===null)start=x(i);}
      else if(start!==null)stop(i);
    }
    if(start!==null)stop(last);
    return bars;
  }
  function csv(data,op,base,live){
    const {names,rows}=data;
    if(!Number.isInteger(base)||base<0||base>=rows.length)fail('相对时刻基准不在记录内。');
    const others=live.filter(c=>c!==op.col);
    const label=names[op.col];
    const header=['time_s','prev_time_s','index_0','zero_time_s','relative_s','kind',
      'encoding','prev_'+label,'now_'+label,...(op.byBit?['set_mask','clear_mask']:[]),
      ...others.flatMap(c=>['prev_'+names[c],'now_'+names[c]])];
    const chunks=[header.map(v=>io.quote(v)).join(',')+'\r\n'];
    let piece='';
    function emit(i){
      const q=op.point(i),prev=rows[i-1],now=rows[i];
      const record=[q.time,prev?prev[0]:'',i,rows[base][0],q.time-rows[base][0],i?'change':'initial',op.mode,
        prev?prev[op.col+1]:'',now[op.col+1]];
      if(op.byBit)record.push(i?asHex(q.set):'',i?asHex(q.clear):'');
      for(const c of others)record.push(prev?prev[c+1]:'',now[c+1]);
      piece+=record.join(',')+'\r\n';
      if(piece.length>65536){chunks.push(piece);piece='';}
    }
    emit(0);
    for(const i of op.changes)emit(i);
    if(piece)chunks.push(piece);
    return chunks;
  }
  return {bits,asHex,identify,preferred,decode,description,intervals,csv};
});