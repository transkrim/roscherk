import {readFileSync as read, writeFileSync, readdirSync, mkdirSync} from 'node:fs';
import {build} from 'esbuild';
import * as icons from 'lucide';
const text=path=>read(path,'utf8');
const b64=path=>read(path).toString('base64');
function svg(name){
  const data=icons[name];
  if(!data)throw Error(name);
  return '<svg aria-hidden="true" class="glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">'+data.map(([t,attrs])=>'<'+t+' '+Object.entries(attrs).map(([k,v])=>k+'="'+v+'"').join(' ')+'/>').join('')+'</svg>';
}
const pdf='node_modules/pdfjs-dist/';
const resources={};
const licenses=[];
for(const dir of ['cmaps','standard_fonts','wasm']){
  for(const file of readdirSync(pdf+dir).sort()){
    const path=pdf+dir+'/'+file;
    if(file.startsWith('LICENSE'))licenses.push(path);
    else if(!file.startsWith('quickjs')&&!file.endsWith('.js'))resources[file]=b64(path);
  }
}
for(const dir of ['pdfjs-dist','pdf-lib','@pdf-lib/standard-fonts','@pdf-lib/upng','pako','tslib','@fontsource-variable/manrope','lucide']){
  const folder='node_modules/'+dir+'/';
  for(const name of readdirSync(folder).sort())if(name.startsWith('LICENSE'))licenses.push(folder+name);
}
const notices=licenses.map(path=>path+'\n\n'+text(path)).join('\n\n');
const target=['chrome130','safari17'];
const worker=await build({entryPoints:[pdf+'legacy/build/pdf.worker.min.mjs'],bundle:true,format:'iife',target,write:false,minify:true,define:{'import.meta.url':'self.location.href'}});
const out=await build({
  entryPoints:['src/app.js'],bundle:true,write:false,minify:true,format:'iife',target,legalComments:'none',
  define:{'import.meta.url':'document.baseURI',__ICONS__:JSON.stringify(Object.fromEntries(['Plus','Download','X'].map(n=>[n,svg(n)]))),
    __RESOURCES__:JSON.stringify(resources),__WORKER__:JSON.stringify(Buffer.from(worker.outputFiles[0].contents).toString('base64')),__DEMO__:JSON.stringify(b64('src/demo.pdf'))}
});
const font=lang=>b64('node_modules/@fontsource-variable/manrope/files/manrope-'+lang+'-wght-normal.woff2');
const css=text('src/styles.css').replace('%%latin%%',font('latin')).replace('%%cyrillic%%',font('cyrillic'));
let html=text('src/index.html').replace(/@([A-Z]\w*)/g,(_,name)=>svg(name))
  .replace('%%logo%%',text('src/logo.svg')).replace('%%illustration%%',text('src/illustration.svg'))
  .replace('%%favicon%%',b64('src/logo.svg')).replace('%%styles%%',()=>css)
  .replace('%%app%%',()=>out.outputFiles[0].text.replace(/<\/script/gi,'<\\/script'))
  .replace('</body>',()=>'<template id="licenses">'+notices.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</template></body>');
mkdirSync('app',{recursive:true});
writeFileSync('Росчерк.html',html);
writeFileSync('app/Лицензии.txt',notices);
console.log('Offline HTML: '+(html.length/1048576).toFixed(2)+' MiB');
