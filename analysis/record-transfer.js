/* Transfer an explicitly selected record between the two local instruments. */
(() => {
  'use strict';
  const readyType = 'motor-toolbox-record-ready';

  function connect({ button, target, section, snapshot, receive, status }) {
    const pending = new Map();
    const origin = location.protocol === 'file:' ? 'null' : location.origin;
    const destinationOrigin = origin === 'null' ? '*' : origin;
    let partner=null;

    function disconnect() {
      if(!partner)return;
      clearTimeout(partner.timer);
      partner.port.close();
      partner=null;
    }
    function waitForRecord(peer) {
      clearTimeout(peer.timer);
      peer.timer=setTimeout(()=>{
        disconnect();
        status('另一工作台未响应。可再次打开，或手动选择原始 CSV。');
      },15000);
    }
    function pair(other,port) {
      disconnect();
      const peer={other,port,timer:0};
      partner=peer;
      port.onmessage=event=>{
        const message=event.data;
        if(message?.type==='left'){disconnect();return;}
        if(message?.type==='received'){clearTimeout(peer.timer);return;}
        if(message?.type!=='record')return;
        clearTimeout(peer.timer);
        try {
          const {csv,source,sample,channel}=message.record;
          if(typeof csv!=='string'||csv.length>5*1024*1024||typeof source!=='string'||
              source.length>550||!Number.isInteger(sample)||!Number.isInteger(channel))throw Error('记录格式有误。');
          receive(csv,source,sample,channel);
          const url=new URL(location.href);
          url.hash=section;
          history.replaceState(null,'',url.href);
          document.getElementById(section).scrollIntoView();
        } catch(error) {
          status('未能接收记录。'+error.message);
        }
        port.postMessage({type:'received'});
      };
      return peer;
    }
    function send(peer,record) {
      waitForRecord(peer);
      peer.port.postMessage({type:'record',record});
    }

    window.addEventListener('message',event=>{
      const notice=event.data;
      if(event.origin!==origin||notice?.type!==readyType)return;
      const request=pending.get(notice.token),port=event.ports[0];
      if(!request||request.child!==event.source||!port)return;
      clearTimeout(request.timer);
      pending.delete(notice.token);
      send(pair(request.child,port),request.record);
    });
    window.addEventListener('pagehide',()=>{
      if(partner)partner.port.postMessage({type:'left'});
      disconnect();
      for(const request of pending.values())clearTimeout(request.timer);
      pending.clear();
    });

    button.addEventListener('click',()=>{
      const record=snapshot();
      if(!record)return;
      if(partner&&!partner.other.closed){
        send(partner,record);
        partner.other.focus();
        return;
      }
      disconnect();
      const token=Array.from(crypto.getRandomValues(new Uint32Array(4)),
        value=>value.toString(16).padStart(8,'0')).join('');
      const url=new URL(target,location.href);
      url.hash='record-'+token;
      const child=window.open(url.href,'_blank');
      if(!child){
        status('浏览器阻止了新标签页。允许本次打开后再试，或在另一工作台手动选择原始 CSV。');
        return;
      }
      const timer=setTimeout(()=>{
        pending.delete(token);
        status('新工作台未接收记录。可重试，或在另一工作台手动打开原始 CSV。');
      },15000);
      pending.set(token,{child,record,timer});
    });

    const match=/^#record-([a-f0-9]{32})$/.exec(location.hash);
    if(!match||!window.opener)return;
    const channel=new MessageChannel();
    waitForRecord(pair(window.opener,channel.port1));
    // Only the two instrument documents hold these ports. Records never enter a URL or storage.
    window.opener.postMessage({type:readyType,token:match[1]},destinationOrigin,[channel.port2]);
    window.opener=null;
  }

  function pack(data, source, sample, channel) {
    const csv = [['time_s', ...data.names].join(','), ...data.rows.map(row => row.join(','))].join('\n');
    return {csv, source, sample, channel};
  }
  globalThis.MotorRecordTransfer = {connect, pack};
})();
