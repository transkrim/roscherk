(async()=>{
  const bridge=window.chrome?.webview||window.webkit?.messageHandlers?.roscherk;
  const send=s=>bridge.postMessage('test:'+s);
  const el=id=>document.getElementById(id);
  async function until(f,label){
    for(let i=0;i<120;i++){
      if(f())return;
      await new Promise(r=>setTimeout(r,100));
    }
    throw Error(label+' '+el('message').innerText);
  }
  window.addEventListener('error',e=>send(e.message));
  window.addEventListener('unhandledrejection',e=>send(e.reason?.message));
  try{
    el('demo').click();
    await until(()=>el('pageCanvas').width>300 && el('overlay').hidden,'load PDF');
    el('draw').click();
    const pad=el('pad'),rect=pad.getBoundingClientRect();
    const evt=(x,y)=>({clientX:rect.left+x,clientY:rect.top+y,pointerId:42,button:0});
    pad.setPointerCapture=()=>{};pad.hasPointerCapture=()=>true;
    pad.onpointerdown(evt(14,32));pad.onpointermove(evt(134,93));pad.onpointermove(evt(301,22));pad.onpointerup(evt(301,22));
    el('drawOk').click();el('save').click();
    await until(()=>el('toast').textContent.includes('PDF сохранена'),'save PDF');
    send('OK');
  }catch(e){send(String(e))}
})()
