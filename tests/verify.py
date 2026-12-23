from pathlib import Path
import math
import json
from PIL import Image
import numpy as np
from pypdf import PdfReader
import pymupdf as fitz

root=Path('tmp/pdfs')
expected=json.loads((root/'rects.json').read_text())
with fitz.open(root/'positions.pdf') as doc:
    assert doc.page_count==4
    for p,(x,y,w,h) in zip(doc,expected):
        info=p.get_image_info()
        assert len(info)==1, 'Duplicate mark'
        box=fitz.Rect(info[0]['bbox'])*p.rotation_matrix
        target=np.array([(x-w/2)*p.rect.width,(y-h/2)*p.rect.height,
                         (x+w/2)*p.rect.width,(y+h/2)*p.rect.height])
        delta=np.abs(target-np.array(list(box))).max()
        assert delta<0.15, (p.rotation,delta,box,target)
        pix=p.get_pixmap()
        rgb=np.frombuffer(pix.samples,dtype=np.uint8).reshape((pix.height,pix.width,3))
        # Verify the orientation of an asymmetrical L mark, using the red and blue bars.
        for channel,dx,dy in [(0,-85,0),(2,25,-40)]:
            ys,xs=np.where((rgb[:,:,channel]>130)&(rgb[:,:,1]<120))
            a=math.radians(23)
            scale=52*72/(25.4*220)
            rx=x*p.rect.width+scale*(dx*math.cos(a)-dy*math.sin(a))
            ry=y*p.rect.height+scale*(dx*math.sin(a)+dy*math.cos(a))
            assert abs(xs.mean()+.5-rx)<1 and abs(ys.mean()+.5-ry)<1
        print(f'Rotation {p.rotation}: max deviation {delta:.3f} pt')

def check_demo(path,pages):
    original=PdfReader('src/demo.pdf')
    saved=PdfReader(path)
    assert len(original.pages)==len(saved.pages)==2
    for idx,(a,b) in enumerate(zip(original.pages,saved.pages)):
        assert a.extract_text()==b.extract_text()
        assert a.mediabox==b.mediabox
        assert 'Подпись' in b.extract_text()
    with fitz.open(path) as doc:
        for i,p in enumerate(doc):
            assert len(p.get_image_info())==int(i in pages)
    print(path, 'text and page checks OK')

check_demo(root/'demo-result.pdf',[0,1])
check_demo(root/'demo-result2.pdf',[0,1])
check_demo(Path(Path('tmp/native-path.txt').read_text(encoding='utf-8-sig')),[0])
with Image.open(root/'image.png') as image:
    assert image.mode=='RGBA'
    assert 655<=image.width<=700 and 150<=image.height<=190
    pixels=np.array(image)
    assert np.mean(pixels[:,:,3]==0)>.8
    ink=pixels[pixels[:,:,3]>150]
    assert len(ink)>6000
    assert np.mean(ink[:,2])>np.mean(ink[:,0])+80
print('Image transparency and blue ink OK')
with fitz.open(root/'scan-signed.pdf') as result,fitz.open(root/'scan.pdf') as original:
    assert len(result[0].get_image_info())==2
    assert len(result[1].get_image_info())==1
    assert result[1].get_pixmap().samples==original[1].get_pixmap().samples
    assert result[0].get_image_info(hashes=True)[0]['digest']==original[0].get_image_info(hashes=True)[0]['digest']
print('Scanned PDF and untouched page OK')
