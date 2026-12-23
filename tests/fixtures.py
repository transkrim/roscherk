from pathlib import Path
from reportlab.pdfgen import canvas
from PIL import Image, ImageDraw
from pypdf import PdfReader, PdfWriter
from pypdf.generic import RectangleObject
import random
import numpy as np

tmp=Path('tmp/pdfs')
tmp.mkdir(exist_ok=True,parents=True)
p=canvas.Canvas(str(tmp/'base.pdf'),pagesize=(612,792),invariant=1)
for n in range(4):
    p.setFont('Helvetica',18)
    p.drawString(90,702,f'Test page {n+1}')
    p.setLineWidth(1.5)
    p.line(100,300,500,300)
    p.showPage()
p.save()
w=PdfWriter(clone_from=str(tmp/'base.pdf'))
for i,page in enumerate(w.pages):
    page.rotate(90*i)
    page.cropbox=RectangleObject([24,40,584,765])
w.write(tmp/'rotated.pdf')
w.encrypt('demo')
w.write(tmp/'protected.pdf')
(tmp/'broken.pdf').write_bytes(b'No PDF here')
# Synthetic blue zigzag on off-white paper with a lighting gradient.
random.seed(15)
y,x=np.mgrid[:380,:1000]
gray=(204+x/24-y/17+np.random.default_rng(42).normal(0,1,(380,1000)))
im=Image.fromarray(np.stack([gray+3,gray,gray-5],axis=-1).clip(0,255).astype('uint8'))
draw=ImageDraw.Draw(im)
draw.line([(170,240),(310,110),(335,270),(495,150),(520,235),(830,179)],(28,53,148),width=12,joint='curve')
im.save(tmp/'photo.jpg',quality=95)
im=Image.new('RGBA',(220,100))
draw=ImageDraw.Draw(im)
draw.rectangle((0,0,49,99),fill='#dc182d')
draw.rectangle((50,0,219,19),fill='#1562ed')
im.save(tmp/'angle.png')
import pymupdf as fitz
with fitz.open('src/demo.pdf') as demo,fitz.open() as scan:
    for sheet in demo:
        page=scan.new_page(width=595,height=842)
        jpeg=sheet.get_pixmap(dpi=150).tobytes('jpeg')
        page.insert_image(page.rect,stream=jpeg)
    scan.save(tmp/'scan.pdf')
