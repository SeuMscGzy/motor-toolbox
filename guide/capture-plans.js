/* A single preparatory sheet for the existing nine workbenches. */
(function(root){
  'use strict';
  function attach(getState){
    const trigger=document.getElementById('capture-open');
    const outline=document.getElementById('capture-plans');
    let fromLink=false;
    function updateLink(key){
      try{history.replaceState(history.state,'',key?'#capture-'+key:'#records');}
      catch{/* Selection remains usable even if local history is unavailable. */}
    }
    const {items,match,search,suggest}=root.MotorCapturePlans;
    const desks=root.MotorRecordTransfer.desks;
    const dialog=document.createElement('dialog');
    dialog.className='capture-dialog';
    dialog.setAttribute('aria-labelledby','cap-title');
    dialog.innerHTML=
      '<header><h2 id="cap-title">采集清单</h2><span>选择测量任务，核对采集信号和记录条件</span>'+
      '<button type="button" id="cap-close" aria-label="关闭采集清单">×</button></header>'+
      '<div class="cap-layout"><aside><input id="cap-filter" type="search" aria-label="查找测量任务" placeholder="查找任务、信号或单位" autocomplete="off" autofocus>'+
      '<div id="cap-list" aria-label="测量任务" role="group"></div></aside>'+
      '<div id="cap-empty" hidden>没有找到匹配的任务。可试试“死区”“角差”或“能量”。</div>'+
      '<section id="cap-details" aria-labelledby="cap-name"><div class="cap-content">'+
      '<div class="cap-top"><h3 id="cap-name"></h3><span id="cap-tool"></span></div>'+
      '<p id="cap-explain"></p><p id="cap-record" hidden></p>'+
      '<table><thead><tr><th>CSV 列名</th><th>单位</th><th>采集内容</th><th id="cap-fit">当前记录中的列</th></tr></thead><tbody></tbody></table>'+
      '<p id="cap-caution"></p>'+
      '<div class="cap-code"><code id="cap-head"></code><button type="button" id="cap-copy">复制表头</button></div>'+
      '<small id="cap-note">空表只有表头。缺少的选填列请整列删除，保留的每一列都要填写数值。</small></div>'+
      '<footer><span id="cap-message" role="status"></span><button type="button" id="cap-save">下载 CSV 空表</button>'+
      '<a class="cap-primary" id="cap-view">查看合成样例 →</a><button class="cap-primary" id="cap-send" type="button"></button></footer>'+
      '</section></div>';
    document.body.append(dialog);
    const $=name=>dialog.querySelector('#cap-'+name);
    const set=(name,value)=>{$(name).textContent=value;};
    const body=dialog.querySelector('tbody');
    const pane=dialog.querySelector('.cap-content');
    let selected=items[0],index=0,state=null;
    const rowButtons=()=>[...$('list').querySelectorAll('button')];
    function select(item,focus=false){
      selected=item;
      if(fromLink&&dialog.open)updateLink(item.key);
      const active=rowButtons().find(b=>b.dataset.item===item.key);
      for(const b of rowButtons())b.setAttribute('aria-pressed',String(b===active));
      if(focus)active?.focus({preventScroll:true});
      active?.scrollIntoView({block:'nearest',behavior:'instant'});
      pane.scrollTop=0;
      const record=state.record;
      const matched=record&&match(item,record.names);
      set('name',item.title);
      set('tool',desks[item.desk][1]);
      set('explain',item.record);
      set('caution',item.check);
      set('message','');
      set('head',item.header);
      $('fit').hidden=$('record').hidden=!record;
      if(record){
        const absent=matched.filter((m,j)=>!item.channels[j].option&&m.state==='unknown').length;
        const unsure=matched.some(m=>m.state==='check');
        const status=absent?absent+' 列未匹配，请核对名称和测点。':unsure?'有列的单位需确认。':'已匹配基本列，请核对测点和量纲。';
        set('record',record.rows.length.toLocaleString('en-US')+' 点　·　'+record.names.length+' 路信号　·　'+status+' 匹配只参考列名。');
      }
      body.replaceChildren();
      for(const [j,c] of item.channels.entries()){
        const row=body.insertRow(),first=row.insertCell();
        const code=document.createElement('code');code.textContent=c.name;first.append(code);
        row.insertCell().textContent=c.unit;
        const label=row.insertCell();label.textContent=c.label;
        if(c.option){
          const em=document.createElement('span');em.className='cap-opt';em.textContent='选填';
          label.append(em);
        }
        if(matched){
          const hit=matched[j],cell=row.insertCell();
          cell.dataset.state=hit.state;
          const value=hit.label+(hit.state==='check'?' · 核对单位':'');
          cell.textContent=value;cell.title=value;
        }
      }
      $('view').hidden=!!record;
      $('send').hidden=!record;
      $('view').href='../analysis/'+desks[item.desk][0]+'.html'+item.tail;
      if(record){
        const reason=state.error(item.desk)||(item.key==='phase'&&record.names.length<3?'三相相量计算需要三路电流。':'');
        $('send').disabled=!!reason;
        set('message',reason||'');
        set('send','带入'+desks[item.desk][1]+' ↗');
      }
    }
    function filter(){
      const plans=search($('filter').value);
      $('list').replaceChildren();
      let last='';
      for(const item of plans){
        if(item.group!==last){
          last=item.group;
          const title=document.createElement('h4');title.textContent=last;
          $('list').append(title);
        }
        const button=document.createElement('button');
        button.type='button';button.dataset.item=item.key;button.textContent=item.title;
        button.setAttribute('aria-controls','cap-details');
        button.onclick=()=>select(item);
        $('list').append(button);
      }
      $('empty').hidden=!!plans.length;$('details').hidden=!plans.length;
      if(plans.length)select(plans.includes(selected)?selected:plans[0]);
    }
    $('filter').oninput=filter;
    dialog.onkeydown=e=>{
      if(e.isComposing||e.keyCode===229)return;
      const editing=e.target===$('filter');
      if(e.key==='Escape'&&editing&&e.target.value){
        e.preventDefault();e.target.value='';filter();return;
      }
      if(!editing&&!$('list').contains(e.target))return;
      const buttons=rowButtons();
      if(!buttons.length)return;
      const first=buttons.findIndex(b=>b.getAttribute('aria-pressed')==='true');
      if((e.key==='Enter'||e.key==='ArrowDown')&&editing){
        e.preventDefault();buttons[first]?.focus();return;
      }
      if(editing)return;
      const next=({ArrowUp:first-1,ArrowDown:first+1,Home:0,End:buttons.length-1})[e.key];
      if(next==null)return;
      e.preventDefault();
      if(next<0){$('filter').focus();return;}
      const button=buttons[next];if(button)select(items.find(i=>i.key===button.dataset.item),true);
    };
    $('save').onclick=()=>{
      const a=document.createElement('a'),blob=new Blob(['\ufeff'+selected.header+'\r\n'],{type:'text/csv;charset=utf-8'});
      const url=URL.createObjectURL(blob);
      a.href=url;a.download='motor-'+selected.key+'-template.csv';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),20000);
    };
    $('copy').onclick=async()=>{
      const ticket=index,current=selected;
      try{
        if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(selected.header);
        else{
          const range=document.createRange();range.selectNodeContents($('head'));
          const sel=getSelection();sel.removeAllRanges();sel.addRange(range);
          if(!document.execCommand('copy'))throw Error('copy');
          sel.removeAllRanges();
        }
        if(ticket===index&&selected===current)set('message','已复制 CSV 表头。');
      }catch{
        if(ticket===index&&selected===current)set('message','请选中表头文字手动复制。');
      }
    };
    $('send').onclick=()=>{
      if(state?.record&&state.record===getState().record){
        const {launch}=state;
        dialog.close();launch(selected.desk,selected.key);
      }
    };
    function show(item,linked=false){
      index++;state=getState();$('filter').value='';
      fromLink=linked&&!!item;
      if(item)selected=item;
      else if(state.record)selected=suggest(state.record.names,state.first);
      if(!dialog.open)dialog.showModal();
      filter();
      fromLink=linked;
      $('filter').focus({preventScroll:true});
    }
    function follow(){
      const named=items.find(item=>location.hash==='#capture-'+item.key);
      if(named||location.hash==='#capture-plans')show(named,true);
      else if(dialog.open&&fromLink){fromLink=false;dialog.close();}
    }
    trigger.onclick=()=>show();
    outline.hidden=true;
    window.addEventListener('hashchange',follow);
    $('close').onclick=()=>dialog.close();
    dialog.addEventListener('close',()=>{
      if(dialog.open)return;
      if(fromLink)updateLink('');
      fromLink=false;index++;state=null;body.replaceChildren();
      if(trigger.getClientRects().length)trigger.focus({preventScroll:true});
    });
    dialog.addEventListener('click',e=>{
      const r=dialog.getBoundingClientRect();
      if(e.target===dialog&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dialog.close();
    });
    trigger.hidden=false;
    follow();
    return {refresh:record=>{trigger.querySelector('span').textContent=record?'核对采集清单':'采集清单与空表';}};
  }
  root.MotorCaptureGuide={attach};
})(globalThis);
