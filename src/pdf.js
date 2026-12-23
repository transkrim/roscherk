import {getDocument,GlobalWorkerOptions} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {PDFDocument,PDFName,PDFDict,degrees} from 'pdf-lib';
import {canvas} from './images.js';

export const decode = base64 => Uint8Array.fromBase64 ? Uint8Array.fromBase64(base64) :
  Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
const resources=__RESOURCES__;
class LocalData {
  async fetch({filename}){
    if(!Object.hasOwn(resources,filename)) throw new Error('Нет встроенного ресурса ' + filename);
    return decode(resources[filename]);
  }
}
GlobalWorkerOptions.workerSrc=URL.createObjectURL(new Blob([decode(__WORKER__)],{type:'text/javascript'}));

export async function readPdf(bytes){
  const port=new Worker(GlobalWorkerOptions.workerSrc);
  GlobalWorkerOptions.workerPort=port;
  const task=getDocument({data:bytes.slice(),isEvalSupported:false,useWorkerFetch:false,
    BinaryDataFactory:LocalData,useSystemFonts:false,stopAtErrors:false});
  GlobalWorkerOptions.workerPort=null;
  const dispose=()=>task.destroy().catch(()=>{}).finally(()=>port.terminate());
  try{
    const reader=await task.promise;
    if(!reader.numPages)throw Error('empty');
    const pdf=await PDFDocument.load(bytes,{updateMetadata:false});
    if(pdf.isEncrypted)throw Error('locked');
    if(pdf.getPageCount()!==reader.numPages)throw Error('pages');
    let signed=false;
    for(const [,o] of pdf.context.enumerateIndirectObjects()){
      if(o instanceof PDFDict && (o.has(PDFName.of('ByteRange')) || o.get(PDFName.of('Type'))===PDFName.of('Sig'))){
        signed=true;break;
      }
    }
    const first=await reader.getPage(1);
    return {reader,bytes,signed,dispose,views:new Map([[1,first.getViewport({scale:1})]])};
  }catch(error){
    await dispose();
    throw error;
  }
}
export async function view(doc,n){
  if(!doc.views.has(n)){
    const page=await doc.reader.getPage(n);
    doc.views.set(n,page.getViewport({scale:1}));
  }
  return doc.views.get(n);
}
export function raster(page,scale){
  const v=page.getViewport({scale});
  const c=canvas(v.width,v.height);
  const task=page.render({canvas:c,viewport:v});
  return {c,task};
}
export function imagePlacement(mark,viewport){
  // The screen origin is top left. PDF coordinates originate at bottom left
  // before the page rotation. Transform the two lower image corners back.
  const a=mark.angle*Math.PI/180,cos=Math.cos(a),sin=Math.sin(a);
  const x=mark.x-(mark.w*cos+mark.h*sin)/2;
  const y=mark.y+(-mark.w*sin+mark.h*cos)/2;
  const [u,v]=viewport.convertToPdfPoint(x,y);
  const [r,t]=viewport.convertToPdfPoint(x+mark.w*cos,y+mark.w*sin);
  const width=Math.hypot(r-u,t-v);
  return {x:u,y:v,width,height:width*mark.h/mark.w,rotate:degrees(Math.atan2(t-v,r-u)*180/Math.PI)};
}
export async function writePdf(doc,marks,assets){
  // Start with the unmodified original on every export.
  const pdf=await PDFDocument.load(doc.bytes.slice(),{updateMetadata:false});
  const images=new Map();
  for(const m of marks){
    if(!images.has(m.asset))images.set(m.asset,await pdf.embedPng(assets.get(m.asset).src));
    const page=pdf.getPage(m.page-1);
    page.drawImage(images.get(m.asset),imagePlacement(m,await view(doc,m.page)));
  }
  return pdf.save({updateFieldAppearances:false});
}
