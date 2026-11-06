# El ícono de la app (SC-6): una casita de cuento al atardecer. Uso: python3 scripts/make-icons.py public/icons
import sys
from PIL import Image, ImageDraw, ImageFilter
S=1024
img=Image.new('RGB',(S,S))
d=ImageDraw.Draw(img)
# Cielo del atardecer: violeta arriba, rosa abajo.
top=(52,36,70); bottom=(214,140,168)
for y in range(S):
    t=y/S
    d.line([(0,y),(S,y)],fill=tuple(int(a+(b-a)*t**1.3) for a,b in zip(top,bottom)))
# Lomita de pasto.
d.ellipse([-300,760,S+300,1500],fill=(92,118,96))
# Casita: paredes crema.
body=(250,236,222); roof=(196,112,142); roofDark=(170,90,120); wood=(128,86,96)
d.rounded_rectangle([290,500,734,820],radius=26,fill=body)
# Chimenea de piedra.
d.rectangle([606,190,670,470],fill=(168,150,158))
d.rectangle([598,180,678,200],fill=(150,132,142))
# Techo redondeado (escamas): un arco grande.
d.pieslice([230,250,794,760],180,360,fill=roof)
# Escamas del techo, solo dentro del techo.
scales=Image.new('RGBA',(S,S),(0,0,0,0)); sd=ImageDraw.Draw(scales)
for row in range(5):
    y=290+row*48
    for i in range(-1,12):
        x=230+i*56+(28 if row%2 else 0)
        sd.arc([x,y,x+56,y+56],0,180,fill=roofDark+(255,),width=6)
mask=Image.new('L',(S,S),0); ImageDraw.Draw(mask).pieslice([238,258,786,752],180,360,fill=255)
img.paste(scales,(0,0),Image.composite(scales,Image.new('RGBA',(S,S),(0,0,0,0)),mask))
d=ImageDraw.Draw(img)
d.rectangle([230,500,794,515],fill=roofDark)
# Puerta redonda con corazón.
d.rounded_rectangle([450,620,574,820],radius=62,fill=wood)
def heart(cx,cy,r,fill):
    d.ellipse([cx-r,cy-r*0.9,cx,cy+r*0.1],fill=fill)
    d.ellipse([cx,cy-r*0.9,cx+r,cy+r*0.1],fill=fill)
    d.polygon([(cx-r*0.98,cy-0.25*r),(cx+r*0.98,cy-0.25*r),(cx,cy+r*1.05)],fill=fill)
heart(512,700,26,(250,214,226))
# Ventanas con luz.
for x in (330,610):
    d.rounded_rectangle([x,600,x+86,690],radius=14,fill=(255,214,140))
    d.line([(x+43,600),(x+43,690)],fill=wood,width=6); d.line([(x,645),(x+86,645)],fill=wood,width=6)
    d.rectangle([x-6,690,x+92,708],fill=(206,128,150))
# Humito en forma de corazón.
heart(640,120,40,(255,236,242))
img=img.filter(ImageFilter.SMOOTH)
out=sys.argv[1]
for size in (180,192,512):
    img.resize((size,size),Image.LANCZOS).save(f'{out}/icon-{size}.png')

