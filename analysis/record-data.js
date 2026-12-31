/* Local numerical records. Browser and Node share the same normalization.
   Values are never evaluated as expressions. Time is in seconds after import. */
(function(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MotorData = api;
})(globalThis, function() {
  'use strict';
  const limits = Object.freeze({bytes:32 * 1024 * 1024, rows:250000, channels:16, columns:65});
  // Read a physical label without scaling its values. Only a desk that names
  // a target unit may convert them (for example mA to A in the tracking desk).
  const displayUnits=Object.freeze({
    a:'A',ma:'mA',ka:'kA',ua:'μA',安:'A',安培:'A',毫安:'mA',微安:'μA',
    v:'V',mv:'mV',kv:'kV',uv:'μV',伏:'V',伏特:'V',毫伏:'mV',
    w:'W',kw:'kW',mw:'mW',nm:'N·m','n·m':'N·m','n*m':'N·m',
    rad:'rad',deg:'deg','°':'°',度:'°',rev:'rev',turns:'rev',圈:'rev',rpm:'rpm',
    'r/min':'r/min','rev/min':'r/min','turn/min':'r/min','转/分':'r/min','转/分钟':'r/min',
    'r/s':'r/s',rps:'r/s','rev/s':'r/s','turn/s':'r/s','turns/s':'r/s','转/秒':'r/s','rad/s':'rad/s',
    'rad/sec':'rad/s','rad_s':'rad/s','deg/s':'deg/s','deg_s':'deg/s','°/s':'deg/s','度/秒':'deg/s',turn:'rev',revs:'rev',degrees:'deg',radians:'rad',
    s:'s',秒:'s',ms:'ms',毫秒:'ms',us:'μs',微秒:'μs',ns:'ns',纳秒:'ns',
    hz:'Hz',khz:'kHz',mhz:'MHz',pu:'pu','%':'%',pct:'%',
    'mm/s':'mm/s','m/s':'m/s','m/s2':'m/s²','m/s^2':'m/s²',g:'g',
    '°c':'°C',degc:'°C',celsius:'°C',counts:'counts',count:'counts',code:'counts',lsb:'counts',码值:'counts',码:'counts',ticks:'ticks'
  });
  function signalLabel(name) {
    const word=String(name).normalize('NFKC').trim();
    const bracket=/[\[(]([^\])]*)[\])]\s*$/.exec(word);
    const suffix=/(?:_|\s+)(rad_s|deg_s)$/i.exec(word)||/(?:_|\s+|\s*\/\s*)([^\s_]+)$/.exec(word);
    let mark=bracket||suffix;
    if(!bracket&&/^(?:i|u|v|phase|phase_current|raw|adc|adc_raw|i_raw|电流|电压)[_ ](?:a|b|c|u|v|w)$/i.test(word))mark=null;
    const raw=(mark?.[1]||'').trim();
    const token=raw.toLowerCase().replace(/[μµ]/g,'u').replace(/\s/g,'');
    const recognized=Object.hasOwn(displayUnits,token);
    const unit=recognized?displayUnits[token]:bracket?raw:'';
    return {word,base:unit?word.slice(0,mark.index).trim():word,raw:unit?raw:'',unit};
  }
  const decimalNumber = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
  const factors = Object.freeze({s:1,ms:1e-3,us:1e-6,ns:1e-9});
  const unitLabels = Object.freeze({s:'秒',ms:'毫秒',us:'微秒',ns:'纳秒',index:'采样序号或计数值'});
  function numeric(text, decimal) {
    if (decimal === ',') {
      if (text.includes('.')) return NaN;
      text = text.replace(',', '.');
    }
    return text.length <= 64 && decimalNumber.test(text) ? Number(text) : NaN;
  }
  function signalValue(text,decimal,base=10){
    if(base===10)return numeric(text,decimal);
    if(base===16 && /^(?:0x)?[0-9a-f]{1,8}$/i.test(text))return parseInt(text,16);
    return NaN;
  }
  // Many loggers use absolute epoch nanoseconds. Subtract the two integer
  // timestamps *before* converting to Number, only when zeroing is requested.
  function makeClock(time,scale,zero,decimal) {
    // Division by the original clock frequency avoids a second rounding
    // through the reciprocal, e.g. 4950 µs displays as 0.00495 s.
    const rate=time.unit==='index'||time.unit==='row'?time.rate:({s:1,ms:1000,us:1e6,ns:1e9})[time.unit];
    const seconds=count=>rate&&scale===1/rate?count/rate:count*scale;
    if(time.wrap){
      if(![16,24,32].includes(time.wrap)||time.unit==='row')throw Error('计数器展开需要实际整数列和受支持的位宽。');
      const modulus=2**time.wrap;
      let prev=0,total=0;
      const fromTick=(text,k,line)=>{
        const u=numeric(text,decimal);
        if(!Number.isInteger(u)||u<0||u>=modulus)
          throw Error('第 '+line+' 行不是 '+time.wrap+' 位无符号计数。请检查位宽、时间列和计数范围。');
        if(!k)total=zero?0:u;
        else{
          const raw=u-prev,delta=raw<0?raw+modulus:raw;
          if(delta===0)throw Error('第 '+line+' 行计数重复，无法判定时间间隔。');
          if(delta>=modulus/2)throw Error('第 '+line+' 行计数间隔达到半个计数周期或出现倒序。请检查复位、丢帧或拼接。');
          if(raw<0)fromTick.wraps++;
          total+=delta;
        }
        prev=u;
        return seconds(total);
      };
      fromTick.wraps=0;
      return fromTick;
    }
    let origin=0,exact=false;
    return (text,k,line)=>{
      let value;
      if(time.unit==='row')return seconds(k);
      if(k===0&&zero&&/^[+-]?\d{15,30}$/.test(text)&&time.unit!=='index'){
        origin=BigInt(text);exact=true;
      }
      if(exact){
        if(!/^[+-]?\d{1,30}$/.test(text))throw Error('第 '+line+' 行大时间戳须为整数。');
        value=Number(BigInt(text)-origin);
      }else{
        const raw=numeric(text,decimal);
        if(!Number.isFinite(raw))throw Error('第 '+line+' 行时间为空或含非数字。');
        if(Number.isInteger(raw)&&!Number.isSafeInteger(raw))throw Error('第 '+line+' 行时间精度不足。请勾选「首点设为 0 s」后用整数时间戳导入。');
        if(time.unit==='index'&&!Number.isSafeInteger(raw))throw Error('第 '+line+' 行采样序号应为可精确表示的整数。');
        if(k===0 && zero)origin=raw;
        value=raw-origin;
      }
      if(Number.isInteger(value)&&!Number.isSafeInteger(value))throw Error('第 '+line+' 行时间差超出精确范围。请先截短记录。');
      return seconds(value);
    };
  }
  function compact(value) {
    return String(value).normalize('NFKC').toLowerCase().replace(/[μµ]/g,'u')
      .replace(/[\s_\/\-.()[\]{}:]/g,'');
  }
  function unitCode(value) {
    const key = compact(value);
    for (const [unit, re] of [
      ['s',/^(?:s|sec|seconds?|秒)$/], ['ms',/^(?:ms|msec|milliseconds?|毫秒)$/],
      ['us',/^(?:us|usec|microseconds?|微秒)$/], ['ns',/^(?:ns|nsec|nanoseconds?|纳秒)$/]
    ]) if (re.test(key)) return unit;
    return '';
  }
  function timeField(value) {
    const key = compact(value);
    if (/^(?:sample|sampleno|sampleindex|index|counter|ticks?|isrcount|序号|样本序号|采样点|采样序号|点号|计数值|计时计数)$/.test(key))
      return {unit:'index', known:false};
    const hit = /^(?:timestamp|elapsedtime|elapsed|relativeTime|time|t|x|时间戳|时间|时刻|相对时间)(.*)$/i.exec(key);
    if (!hit) return null;
    const unit = unitCode(hit[1]);
    return hit[1] && !unit ? null : {unit,known:!!unit};
  }

  // Handle quoted headers and escaped double quotes. A physical record must
  // stay on one line so an error always points back to the original row.
  function fields(line, delimiter, number) {
    if (line.length > 65536) throw Error('第 '+number+' 行过长。请检查分隔符和换行。');
    if (!line.includes('"')) return line.split(delimiter,limits.columns+1).map(s=>s.trim());
    const row=[];
    let cell='', quote=false, closed=false;
    for (let i=0; i<line.length; ++i) {
      const ch=line[i];
      if (quote) {
        if (ch!=='"') cell+=ch;
        else if (line[i+1]==='"') { cell+='"'; ++i; }
        else {quote=false;closed=true;}
      } else if (ch===delimiter) {
        row.push(cell.trim()); cell=''; closed=false;
      } else if (ch==='"' && !cell.trim() && !closed) {
        cell=''; quote=true;
      } else if (ch==='"' || (closed && ch.trim())) {
        throw Error('第 '+number+' 行的引号或分隔符不配对。');
      } else cell+=ch;
    }
    if (quote) throw Error('第 '+number+' 行引号未闭合。不支持跨行字段。');
    row.push(cell.trim());
    return row;
  }

  // Restrict instrument detection to named, documented layouts. Keep the
  // acquired time column when it exists. No probe ratio is applied twice.
  function scopeLayout(doc){
    const {rows,start}=doc;
    const first=rows[start].trim();
    if(!first.includes(',')||first.includes(';')||first.includes('\t'))return doc;
    if(!/^(?:"?(?:record length|model|waveform type|horizontal units|x[ -]?axis|ch(?:annel)?[ _]*\d|x)(?:"|,|\s)|.*,\s*"?start"?\s*,\s*"?increment"?)/i.test(first))return doc;
    const parse=j=>fields(rows[j],',',j+1);
    const header=parse(start);
    const key=compact(header[0]);
    const number=v=>numeric(v||'','.');
    const value=v=>Number.isFinite(number(v));
    const bad=m=>{throw Error('示波器记录：'+m);};
    const decorate=(name,unit)=>{
      const map={volt:'V',volts:'V',amp:'A',amps:'A',ampere:'A',amperes:'A',second:'s',seconds:'s'};
      const display=Object.hasOwn(map,unit.toLowerCase())?map[unit.toLowerCase()]:unit;
      return !display||signalLabel(name).unit?name:name+' ['+display+']';
    };
    const join=arr=>arr.map(x=>quote(x,false)).join(',');
    if(key==='recordlength'&&value(header[1])&&value(header[3])&&value(header[4])){
      // Some TDS files put scope settings to the LEFT of the samples,
      // including in the very first row. Only columns 4 and 5 are signals.
      const meta=new Map();
      for(let j=start;j<Math.min(rows.length,start+64);j++){
        const cells=parse(j);
        if(cells[0])meta.set(compact(cells[0]),cells[1]||'');
      }
      if(!meta.has('sampleinterval'))return doc;
      const unit=unitCode(meta.get('horizontalunits')||'');
      if(!unit)bad('横轴不是已知时间单位。请导出时域波形，不能把频谱当作时间记录。');
      if(number(header[1])!==rows.length-start)bad('Record Length 与实际样本数不符。请检查文件是否完整。');
      const signal=decorate(meta.get('source')||'CH1',meta.get('verticalunits')||'');
      const raw=[join(['time_'+unit,signal])];
      for(let j=start;j<rows.length;j++){
        const cells=parse(j);
        if(!value(cells[3])||!value(cells[4])||cells.slice(5).some(Boolean))
          bad('第 '+(j+1)+' 行不符合单通道时域格式。');
        raw.push(cells[3]+','+cells[4]);
      }
      return {rows:raw,start:0,offset:start-1,scope:'已从仪器参数旁的第 4、5 列读取时间与信号，保留文件首个样本。'};
    }
    const tail=header.findIndex(c=>compact(c)==='start');
    if(tail>=1&&compact(header[tail+1]||'')==='increment'&&rows[start+1]&&
        !header.slice(tail+2).some(Boolean)){
      const labels=header.slice(0,tail),units=parse(start+1);
      const present=/^(x|xaxis|time|t)$/.test(key);
      if(!labels.slice(present?1:0).every(s=>/^(?:ch(?:annel)?[ _]*\d+|math\d*|ref\d*)$/i.test(s)))return doc;
      if(labels.length<=Number(present))return doc;
      if(units.slice(0,tail).some(value)||!value(units[tail])||!value(units[tail+1]))return doc;
      const begin=number(units[tail]),step=number(units[tail+1]),unit=present?unitCode(units[0]):'s';
      if(!unit)bad('X 列的单位不明确。请核对横轴并将其换算为时间。');
      if(!present&&!(step>0))bad('Increment 必须大于零，不能重建时间轴。');
      const names=labels.map((name,i)=>decorate(name,units[i]||''));
      if(present)names[0]='time_'+unit;else names.unshift('time_s');
      const data=[join(names)];
      for(let j=start+2;j<rows.length;j++){
        const cells=parse(j);
        if(cells.length<tail||cells.slice(tail).some(Boolean)||!cells.slice(0,tail).every(value))
          bad('第 '+(j+1)+' 行与通道表头不一致。');
        const row=cells.slice(0,tail);
        if(!present)row.unshift(begin+(j-start-2)*step);
        data.push(row.join(','));
      }
      const hint=present?'已按 X 列标明的单位读取各点时间，未用 Start 和 Increment 替换时间列。':
        '文件无逐点时间。按 Start = '+begin+' s、Increment = '+step+' s 重建时间轴，请先确认二者均以秒为单位。';
      return {rows:data,start:0,offset:start+1,scope:hint,rebuilt:!present};
    }
    if(key==='xaxis'&&rows[start+1]){
      const units=parse(start+1),unit=unitCode(units[0]);
      if(!unit||units.length!==header.length||units.slice(1).some(value))return doc;
      const names=header.map((name,i)=>i?decorate(/^\d+$/.test(name)?'CH'+name:name,units[i]):'time_'+unit);
      return {rows:[join(names),...rows.slice(start+2)],start:0,offset:start+1,scope:'按 x-axis 列与独立单位行读取。请核对实际通道与探头倍率。'};
    }
    if(['model','recordlength','waveformtype','horizontalunits'].includes(key)){
      let unit='',units=[],hasInterval=false,hasCount=false;
      for(let j=start;j<Math.min(start+64,rows.length);j++){
        if(!rows[j].trim())continue;
        const cells=parse(j),title=compact(cells[0]);
        if(value(cells[0]))break;
        if(title==='horizontalunits')unit=unitCode(cells[1]||'');
        if(title==='verticalunits')units=cells.slice(1);
        if(title==='sampleinterval')hasInterval=value(cells[1]);
        if(title==='recordlength')hasCount=value(cells[1]);
        if(title==='time'&&unit&&hasCount&&hasInterval&&cells.length>=2&&j+1<rows.length&&value(parse(j+1)[0])){
          const names=cells.map((label,i)=>i?decorate(label,units[i-1]||''):'time_'+unit);
          return {rows:[join(names),...rows.slice(j+1)],start:0,offset:j,
            scope:'已读取 TIME 列和横轴单位，波形数据从原文件第 '+(j+2)+' 行开始。'};
        }
      }
    }
    return doc;
  }
  // Join only simultaneously acquired signals. Identical sample counts do
  // not suffice. Never trim, interpolate or shift to align independent trials.
  function mergeChannels(records) {
    if(!Array.isArray(records)||records.length<2||records.length>limits.channels)
      throw Error('可同时打开 2 至 16 个同步文件。');
    const names=records.flatMap(r=>r.names);
    if(names.length>limits.channels)throw Error('合计超过 16 路信号，请先减少文件或通道。');
    const clock=records[0].rows,step=stats(clock).min;
    for(const [j,r] of records.entries()){
      if(r.rows.length!==clock.length)
        throw Error('第 '+(j+1)+' 份记录的样本数不同。两次试验请用“两次调试记录对比”。');
      if(j===0)continue;
      for(let k=0;k<clock.length;k++){
        const a=clock[k][0],b=r.rows[k][0];
        const eps=Math.min(step*1e-6,16*Number.EPSILON*Math.max(Math.abs(a),Math.abs(b),step));
        if(!Number.isFinite(b)||Math.abs(a-b)>eps)
          throw Error('第 '+(j+1)+' 份记录在第 '+(k+1)+' 个样点的时刻不一致（'+b+' s，首份为 '+a+' s）。请核对触发和采样时基，两次试验请用“两次调试记录对比”。');
      }
    }
    const used=new Set(),source=[0];
    const labels=records.flatMap((record,j)=>record.names.map(name=>{
      source.push(j+1);
      const prefix=names.indexOf(name)===names.lastIndexOf(name)?'':(j+1)+' · ';
      let label=prefix+name,count=1;
      while(used.has(label))label=(++count)+' · '+prefix+name;
      used.add(label);
      return label;
    }));
    const data=[['time_s',...labels].map(n=>quote(n,false)).join(',')];
    for(let k=0;k<clock.length;k++){
      const row=[clock[k][0]];
      for(const record of records)row.push(...record.rows[k].slice(1));
      data.push(row.join(','));
    }
    return {rows:data,start:0,source,scope:'时间已逐点核对，未移动或插补样本。请确认所选文件来自同一次同步采集。'};
  }
  function linesOf(text) {
    if (typeof text!=='string' || !text) throw Error('文件为空。');
    if (text.length>limits.bytes*2) throw Error('文本太大，请先截取有用的记录段。');
    const rows=text.replace(/^\uFEFF/,'').split(/\r\n?|\n/,limits.rows+502);
    if (rows.length >= limits.rows+502) throw Error('文件超过 250,000 点。请先截取调试区间。');
    while (rows.length && !rows.at(-1).trim()) rows.pop();
    const start=rows.findIndex(s=>s.trim());
    if (start<0) throw Error('文件中没有有效记录。');
    return scopeLayout({rows,start});
  }

  function detect(rows, start, force) {
    let first=null;
    const count=Math.min(rows.length,start+64);
    for(let pos=start;pos<count;++pos) {
      const line=rows[pos];
      const delimiters=force ? [force] : ['\t',';',','];
      for(const sep of delimiters) {
        if(!line.includes(sep))continue;
        let parts;
        try{parts=fields(line,sep,pos+1);}catch{continue;}
        if(parts.length<2 || parts.length>limits.columns)continue;
        const numericRow=parts.every(x=>Number.isFinite(numeric(x,sep===';' && x.includes(',')?',':'.')));
        if(!first)first={pos,sep};
        if(parts.some(name=>timeField(name)?.known))return {pos,sep};
        // Do not jump over the first samples to a second export or table.
        if(numericRow)return first;
        if(parts.some(n=>timeField(n)) && pos+1<rows.length) {
          let next;
          try{next=fields(rows[pos+1],sep,pos+2);}catch{continue;}
          if(next.length===parts.length && next.some(x=>unitCode(x) || Number.isFinite(numeric(x,'.')) || (sep!==',' && Number.isFinite(numeric(x,',')))))
            return {pos,sep};
        }
      }
    }
    return first || {pos:start,sep:force || ','};
  }

  function inspect(input, options={}) {
    const doc = typeof input==='string' ? linesOf(input) : input;
    const {rows,start} = doc;
    if(options.delimiter && ![',',';','\t'].includes(options.delimiter)) throw Error('未知分隔符。');
    const found=detect(rows,start,options.delimiter);
    const headerIndex=options.startRow===undefined ? found.pos : options.startRow-1;
    const sep=options.delimiter || found.sep;
    if(!Number.isInteger(headerIndex) || headerIndex<0 || headerIndex>=rows.length ||
       headerIndex>500) throw Error('起始行应在文件前 501 行内。');
    const first=fields(rows[headerIndex],sep,headerIndex+1);
    let commaHint=false;
    if(!options.decimal&&sep!==','){
      for(let j=headerIndex;j<Math.min(rows.length,headerIndex+5);++j){
        const cells=fields(rows[j],sep,j+1);
        if(cells.some(c=>c.includes(',')&&Number.isFinite(numeric(c,',')))){commaHint=true;break;}
      }
    }
    const decimal=options.decimal || (commaHint?',':'.');
    const hasHeader=options.header ?? !first.every(x=>Number.isFinite(numeric(x,decimal)));
    let dataIndex=headerIndex + Number(hasHeader);
    const columns=first.map((s,i)=>hasHeader?s:'CH'+(i+1));
    const rawNames=columns.slice();
    let unitRow=false;
    if(hasHeader && dataIndex<rows.length){
      const next=fields(rows[dataIndex],sep,dataIndex+1);
      // Some scopes put a separate units line under the channel labels.
      unitRow=next.length===columns.length && next.some((s,i)=>unitCode(s) && timeField(columns[i])) &&
        next.every(s=>!s || (!Number.isFinite(numeric(s,decimal)) && s.length<=24));
      if(unitRow) {
        next.forEach((s,i)=>{
          if(!s)return;
          const mark=timeField(columns[i]);
          if(mark?.known && unitCode(s) && mark.unit!==unitCode(s))throw Error('表头与单位行的时间单位矛盾。');
          if(!mark?.known && !/[\])）］]$/.test(columns[i]))columns[i]+=' ['+s+']';
        });
        ++dataIndex;
      }
    }
    const clocks=columns.map(timeField);
    const known=clocks.map((f,i)=>f?.known?i:-1).filter(i=>i>=0);
    const index=known[0] ?? clocks.findIndex(c=>c);
    const unit=clocks[index]?.unit || '';
    const duplicate=new Set(columns).size!==columns.length;
    const firstData=dataIndex<rows.length?fields(rows[dataIndex],sep,dataIndex+1):[];
    const largeClock=firstData[index] && /^[+-]?\d{16,30}$/.test(firstData[index]) && !Number.isSafeInteger(Number(firstData[index]));
    const hasText=firstData.some((v,i)=>i!==index && v && !Number.isFinite(numeric(v,decimal)));
    const needsMapping=!!doc.scope || !!hasText || !!largeClock || commaHint || known.length!==1 || !hasHeader || headerIndex!==start ||
      columns.length>limits.channels+1 || duplicate || columns.some(n=>!n || n.length>80);
    const names=columns.map((s,i)=>s || 'CH'+(i+1));
    return {doc,delimiter:sep,decimal,commaHint,largeClock:!!largeClock,headerIndex,hasHeader,dataIndex,unitRow,rawNames,
      names,needsMapping,clock:{index,unit},count:rows.length-dataIndex};
  }

  function selection(info, options) {
    const {names,clock}=info;
    if(!options.signals && info.hasHeader && info.rawNames.some(n=>!n))throw Error('信号列名不能为空，请为导入列命名。');
    if(names.length>limits.columns)throw Error('文件最多可含 65 列。请先保留要分析的信号。');
    if(!options.time && names.filter(n=>timeField(n)?.known).length>1)
      throw Error('记录包含多个时间列，请明确选择时间来源。');
    const time=options.time || clock;
    const valid=i=>Number.isInteger(i) && i>=0 && i<names.length;
    if(!options.time && (time.index<0 || !time.unit || time.unit==='index'))
      throw Error('未确认时间轴。可将首列命名为 time_s，或指定时间列与单位、采样频率。');
    const synthetic=time.unit==='row';
    const timeIndex=synthetic?-1:time.index;
    if(!synthetic && !valid(timeIndex))throw Error('请选择实际时间列或使用固定采样频率。');
    const sampled=synthetic || time.unit==='index';
    if(!sampled && !Object.hasOwn(factors,time.unit))throw Error('请确认时间单位，不能从列名判断时不自动假定为秒。');
    if(sampled && !(Number.isFinite(time.rate) && time.rate>0 && time.rate<=1e12))
      throw Error('请填写正确的采样频率，单位 Hz。');
    if(time.wrap&&(![16,24,32].includes(time.wrap)||synthetic))
      throw Error('请选择实际计数列和受支持的位宽。');
    const scale=sampled?1/time.rate:factors[time.unit];
    const cols=options.signals || names.map((name,index)=>({name,index})).filter(a=>a.index!==timeIndex);
    if(!Array.isArray(cols)||!cols.length||cols.length>limits.channels)throw Error('请选择 1–16 个信号通道。');
    const used=new Set(),labels=new Set();
    const signals=cols.map(s=>{
      const index=typeof s==='number'?s:s.index;
      if(!valid(index)||index===timeIndex||used.has(index))throw Error('不能重复使用信号列或将时间列当作信号。');
      const name=String(s.name??names[index]).trim(), gain=s.gain??1, offset=s.offset??0;
      if(!name || name.length>80 || /[\x00-\x1f\u007f]/.test(name) || labels.has(name) || name==='time_s')
        throw Error('信号名须互不重复且不超过 80 字，不能含控制符或使用 time_s。');
      if(!Number.isFinite(gain) || gain===0 || !Number.isFinite(offset))
        throw Error(name+' 的倍率须为非零有限数，偏移量须为有限数。');
      used.add(index);labels.add(name);
      const base=s.base??10;
      if(base!==10&&base!==16)throw Error('请选择十进制或无符号十六进制。');
      return {index,name,gain,offset,base};
    });
    return {timeIndex,scale,signals,time:{...time},zero:!!options.zero};
  }

  function stats(rows) {
    const n=rows.length, span=rows[n-1][0]-rows[0][0], dt=span/(n-1);
    let min=Infinity,max=0,at=0;
    for(let i=1;i<n;++i) {
      const gap=rows[i][0]-rows[i-1][0];
      if(gap>max){max=gap;at=i;}
      if(gap<min)min=gap;
    }
    if(!(min>0 && dt>0 && Number.isFinite(1/dt) && Number.isFinite(span)))
      throw Error('时间间隔过小或超出范围，请确认单位和时间精度。');
    const jitter=Math.max(Math.abs(max-dt),Math.abs(min-dt))/dt;
    return {n,span,dt,fs:1/dt,min,max,at,jitter};
  }

  function* chunks(info, minSamples=64, options={}) {
    const {timeIndex,scale,signals,time,zero}=selection(info,options);
    const {names:labels,doc,dataIndex,count,delimiter,decimal}=info;
    if(!Number.isInteger(minSamples)||minSamples<2)throw Error('样本下限无效。');
    if(count<minSamples||count>limits.rows)
      throw Error('总记录应有 '+minSamples+' 至 250,000 个样本。实际有 '+count+' 个。');
    const rows=new Array(count);
    const convert=makeClock(time,scale,zero,decimal);
    for(let k=0;k<count;++k){
      const number=dataIndex+k+1+(doc.offset||0);
      const cells=fields(doc.rows[dataIndex+k],delimiter,number);
      if(cells.length!==labels.length)
        throw Error('第 '+number+' 行有 '+cells.length+' 列，应有 '+labels.length+' 列。请检查空行和分隔符。');
      const t=convert(cells[timeIndex],k,number);
      if(!Number.isFinite(t) || Math.abs(t)>1e100)throw Error('第 '+number+' 行的时间超出数值范围。');
      if(k && t<=rows[k-1][0])throw Error('第 '+number+' 行的时间没有严格递增。请检查重复时间戳、计数回绕或记录拼接。');
      const row=new Array(signals.length+1);
      row[0]=t;
      for(let j=0;j<signals.length;++j){
        const {index,name,gain,offset,base}=signals[j];
        const rawValue=signalValue(cells[index],decimal,base);
        if(!Number.isFinite(rawValue))throw Error('第 '+number+' 行「'+name+'」有空值或非数字。');
        const value=rawValue*gain+offset;
        if(!Number.isFinite(value) || Math.abs(value)>1e100)throw Error('第 '+number+' 行「'+name+'」超出可处理数值范围。');
        row[j+1]=value;
      }
      rows[k]=row;
      if((k+1)%4096===0)yield (k+1)/count;
    }
    return {names:signals.map(s=>s.name),rows,meta:{time,zero,signals,sourceColumn:labels[timeIndex]||'采样顺序',
      startRow:dataIndex+1+(doc.offset||0),wraps:convert.wraps||0,stats:stats(rows)}};
  }

  function parse(text, minSamples=64, options={}) {
    const info=typeof text==='string'?inspect(text,options):text;
    const reader=chunks(info,minSamples,options);
    for(;;){
      const next=reader.next();
      if(next.done)return next.value;
    }
  }

  async function parseAsync(info, minSamples, options, onProgress, active=()=>true) {
    const reader=chunks(info,minSamples,options);
    for(;;){
      if(!active())return null;
      const next=reader.next();
      if(next.done)return next.value;
      if(info.count>16384){
        onProgress?.(next.value);
        await new Promise(resolve=>setTimeout(resolve,0));
      }
    }
  }

  function nearest(rows,t,lo=0,hi=rows.length-1){
    const start=lo;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(rows[mid][0]<t)lo=mid+1;else hi=mid;
    }
    return lo>start && t-rows[lo-1][0]<=rows[lo][0]-t ? lo-1 : lo;
  }

  // The plot may be a thousand pixels wide and the file a quarter million
  // samples long. Keep the first, extrema and last sample of each time bin,
  // in their original order. Calculations always use the underlying rows.
  function envelope(rows, column, first, last, pixels, time=r=>r[0]){
    if(!Number.isInteger(first)||!Number.isInteger(last)||first<0||last>=rows.length || last<first ||
       !(Number.isFinite(pixels)&&pixels>=1))throw Error('绘图区间无效。');
    const read=typeof column==='function'?column:r=>r[column];
    const width=Math.floor(pixels);
    if(last-first+1<=4*width)return Array.from({length:last-first+1},(_,j)=>first+j);
    const origin=time(rows[first]), span=time(rows[last])-origin;
    if(!(span>0))throw Error('绘图时间没有递增。');
    let prev=-1, left=first, low=first, high=first;
    const out=[];
    function append(i){if(out.at(-1)!==i)out.push(i);}
    function flush(end){
      append(left);append(Math.min(low,high));append(Math.max(low,high));append(end);
    }
    for(let i=first;i<=last;++i){
      const bin=Math.min(width-1, Math.floor((time(rows[i])-origin)/span*width));
      if(bin!==prev){
        if(i>first)flush(i-1);
        left=low=high=i;prev=bin;
      } else {
        if(read(rows[i])<read(rows[low]))low=i;
        if(read(rows[i])>read(rows[high]))high=i;
      }
    }
    flush(last);
    return out;
  }

  function quote(value, protect=true){
    let s=String(value);
    if(protect && typeof value==='string' && /^[\s]*[=+@-]/.test(s))s="'"+s;
    return /[",\t;\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;
  }
  function csv(data,first=0,last=data.rows.length-1,protect=true){
    const lines=[['time_s',...data.names].map(name=>quote(name,protect)).join(',')];
    for(let j=first;j<=last;++j)lines.push(data.rows[j].join(','));
    return lines.join('\n')+'\n';
  }
  // CSV result metadata may carry only canonical labels from the fixed list,
  // never arbitrary text entered as a channel name.
  const knownUnits=Object.freeze([...new Set(Object.values(displayUnits))]);
  return {limits,unitLabels,signalLabel,knownUnits,factors,timeField,numeric,signalValue,makeClock,fields,linesOf,inspect,selection,parse,parseAsync,
          stats,nearest,envelope,quote,csv,mergeChannels};
});
