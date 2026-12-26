/* Offline oscilloscope CSV parser and radix-2 amplitude spectrum. */
(function(root,factory) {
  const api={...factory(),startCsv,connectTransfer};
  if(typeof module!=='undefined' && module.exports) module.exports=api;
  else root.RecordSpectrum=api;

  // The file chooser can be used while deferred scripts are still loading.
  // Capture the selection before a sample resets the form, then use the normal reader.
  function startCsv(input,showSample,open){
    const pending=input?.files?.[0];
    showSample();
    if(!input)return;
    function read(file){
      if(!file)return;
      input.value='';
      open(file);
    }
    input.addEventListener('change',()=>read(input.files[0]));
    read(pending);
  }

  // The link between workbenches is optional. Retry only its own static script,
  // leaving the current file, cursor and analysis window untouched.
  function connectTransfer(options,refresh){
    if(root.MotorRecordTransfer)return root.MotorRecordTransfer.connect(options);
    const {button}=options, note=button.nextElementSibling, help=note.textContent;
    button.disabled=true;
    note.textContent='正在重新连接两个工作台…';
    const retry=button.ownerDocument.createElement('script');
    retry.src='./record-transfer.js?retry=1';
    retry.onload=retry.onerror=()=>{
      if(!root.MotorRecordTransfer){
        note.textContent='暂时无法传递记录。请在另一工作台打开同一份 CSV。';
        return;
      }
      root.MotorRecordTransfer.connect(options);
      note.textContent=help;
      button.disabled=false;
      refresh?.();
    };
    button.ownerDocument.head.append(retry);
  }
})(globalThis, function(){
  'use strict';
  const number=/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
  const maxPoints=65536;
  function parse(text,minSamples=64){
    const lines=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
    const names=(lines.shift()||'').split(',').map(s=>s.trim());
    if(names.length<2||names.length>9||names[0]!=='time_s'||new Set(names).size!==names.length||names.some(s=>!s||s.length>55||s.includes('"')))
      throw Error('首列必须是 time_s，后接 1–8 个不重复的简短列名；不支持引用字段。');
    if(lines.length<minSamples||lines.length>20000)throw Error('总记录应有 '+minSamples+' 至 20,000 个样本。');
    const rows=lines.map((line,i)=>{
      const cells=line.split(',').map(s=>s.trim());
      if(cells.length!==names.length||cells.some(v=>!number.test(v)))throw Error('第 '+(i+2)+' 行有空值、非数字或列数不一致。');
      const row=cells.map(Number);
      if(row.some(v=>!Number.isFinite(v)||Math.abs(v)>1e100))throw Error('第 '+(i+2)+' 行超出可处理数值范围。');
      return row;
    });
    for(let i=1;i<rows.length;i++)if(rows[i][0]<=rows[i-1][0])throw Error('第 '+(i+2)+' 行的时间没有严格递增。');
    return { names:names.slice(1), rows };
  }
  function sample(coherent=true){
    return {names:['A 相 [A]','B 相 [A]'],rows:Array.from({length:2048},(_,i)=>{
      const t=i/1600, a=2*Math.PI*(coherent?50:53)*t;
      return [t,.3+4*Math.sin(a)+.6*Math.sin(5*a+.3),.1+4*Math.sin(a-2*Math.PI/3)+.6*Math.sin(5*a+.5)];
    })};
  }
  function aliasSample(fs){
    if(fs!==800&&fs!==2000)throw new RangeError('Only the two fixed sample rates belong to this teaching fixture.');
    const f=720;
    return {names:['合成 720 Hz [归一化]'],rows:Array.from({length:1024},(_,i)=>[i/fs,Math.cos(2*Math.PI*f*i/fs)])};
  }
  function calculate(rows,channel,start,n,kind='hann',removeMean=true){
    if(!Array.isArray(rows)||!rows.length||!Array.isArray(rows[0]))throw Error('记录为空或格式无效。');
    const validSize=Number.isInteger(n)&&n>=64&&n<=maxPoints&&(n&(n-1))===0;
    if(!validSize||!Number.isInteger(start)||start<0||start+n>rows.length||!Number.isInteger(channel)||channel<0||channel>=rows[0].length-1)throw Error('请选择有效的通道和 FFT 窗。');
    if(kind!=='rect'&&kind!=='hann')throw Error('窗函数无效。');
    const dt=(rows[start+n-1][0]-rows[start][0])/(n-1), fs=1/dt;
    if(!Number.isFinite(fs)||!Number.isFinite(n*dt)||dt<=0)throw Error('时间戳跨度超出了计算范围。');
    let jitter=0, meanDelta=0;
    const origin=rows[start][channel+1];
    if(!Number.isFinite(origin))throw Error('所选窗口含非有限数值。');
    for(let i=0;i<n;i++){
      const row=rows[start+i];
      if(!Array.isArray(row)||!Number.isFinite(row[0])||!Number.isFinite(row[channel+1]))throw Error('所选窗口含非有限数值。');
      const time=row[0];
      if(i>0)jitter=Math.max(jitter,Math.abs((time-rows[start+i-1][0])/dt-1));
      meanDelta+=(row[channel+1]-origin)/n;
    }
    if(jitter>.01+1e-12)throw Error('此窗内最大间隔偏差为 '+(100*jitter).toFixed(2)+'%，超过 1%。先检查缺帧、重采样或换一个窗口。');
    const mean=origin+meanDelta;
    const times=new Float64Array(n), values=new Float64Array(n), re=new Float64Array(n), im=new Float64Array(n);
    let weightSum=0, bitReverse=0, localPeak=0;
    for(let i=0;i<n;i++){
      const w=kind==='hann'?.5-.5*Math.cos(2*Math.PI*i/n):1;
      weightSum+=w;
      times[i]=rows[start+i][0]-rows[start][0];
      values[i]=rows[start+i][channel+1];
      const processed=removeMean?(values[i]-origin)-meanDelta:values[i];
      localPeak=Math.max(localPeak,Math.abs(processed));
      re[bitReverse]=processed*w;
      let bit=n>>>1;
      while(bit&&(bitReverse&bit)){bitReverse^=bit;bit>>>=1;}
      bitReverse^=bit;
    }
    for(let len=2;len<=n;len*=2){
      const half=len/2, a=-2*Math.PI/len, c=Math.cos(a), s=Math.sin(a);
      for(let i=0;i<n;i+=len){
        let wr=1,wi=0;
        for(let j=0;j<half;j++){
          const p=i+j,q=p+half, tr=wr*re[q]-wi*im[q], ti=wr*im[q]+wi*re[q];
          re[q]=re[p]-tr;im[q]=im[p]-ti;re[p]+=tr;im[p]+=ti;
          [wr,wi]=[wr*c-wi*s,wr*s+wi*c];
        }
      }
    }
    const df=fs/n, bins=Array.from({length:n/2+1},(_,k)=>({frequency:df*k,amplitude:Math.hypot(re[k],im[k])/weightSum*(k===0||k===n/2?1:2)}));
    const peaks=bins.map((b,i)=>({...b,i})).filter((b,i)=>i>0&&b.amplitude>localPeak*1e-9&&b.amplitude>=bins[i-1].amplitude&&(i===bins.length-1||b.amplitude>bins[i+1].amplitude)).sort((a,b)=>b.amplitude-a.amplitude).slice(0,5);
    return {n,fs,dt,df,jitter, mean, bins,peaks,values,times};
  }
  return {parse,sample,aliasSample,calculate,maxPoints};
});
