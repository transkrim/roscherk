from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.colors import HexColor

for font,file in [('Regular','arial'),('Bold','arialbd')]:
    pdfmetrics.registerFont(TTFont(font,'C:/Windows/Fonts/'+file+'.ttf'))

p=canvas.Canvas('src/demo.pdf',pagesize=(595,842),invariant=1)
p.setTitle('Пример заявления')
for n in (1,2):
    def line(x,y,s,font='Regular',size=12,color='#1b2841'):
        p.setFillColor(HexColor(color))
        p.setFont(font,size)
        p.drawString(x,y,s)
    line(56,776,'ОБРАЗЕЦ', 'Bold',11,'#5866ad')
    line(506,776,f'{n} / 2','Regular',10,'#69738c')
    p.setStrokeColor(HexColor('#cbd3e5'))
    p.line(56,760,539,760)
    line(324,711,'Руководителю учебного центра')
    line(324,690,'от участника программы')
    line(56,601,'Заявление' if n==1 else 'Подтверждение','Bold',24)
    if n==1:
        lines=['Прошу записать меня на практическое занятие по работе с документами','в электронном виде и предоставить доступ к учебным материалам.','','С расписанием занятий ознакомлен.']
    else:
        lines=['Подтверждаю получение учебных материалов и программы занятия.','','В состав комплекта входят рабочая тетрадь и справочник участника.']
    for j,text in enumerate(lines):
        line(56,548-j*24,text,'Regular',13)
    line(56,281,'Участник программы','Bold')
    p.setStrokeColor(HexColor('#53627a'))
    p.line(56,221,222,221);p.line(338,221,538,221)
    line(56,202,'Дата','Regular',10,'#69738c')
    line(338,202,'Подпись','Regular',10,'#69738c')
    p.setStrokeColor(HexColor('#cbd3e5'))
    p.line(56,90,539,90)
    line(56,67,'Пример документа для работы в программе «Росчерк»','Regular',10,'#69738c')
    p.showPage()
p.save()
