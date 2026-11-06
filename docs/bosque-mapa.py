# Dibuja docs/bosque-mapa.svg (el mapa de docs/bosque.md). Uso: python3 docs/bosque-mapa.py; PNG con chromium --headless --screenshot
import math
W=260
def P(x,z): return (x, -z)
out=[]
add=out.append
add(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-130 -130 {W} {W}" width="780" height="780" font-family="Georgia, serif">')
add('<rect x="-130" y="-130" width="260" height="260" fill="#241a30"/>')
add('<defs><clipPath id="mundo"><circle cx="0" cy="0" r="109"/></clipPath><radialGradient id="fog"><stop offset="0.75" stop-color="#3a4a45"/><stop offset="1" stop-color="#5b4466"/></radialGradient></defs>')
add('<circle cx="0" cy="0" r="110" fill="url(#fog)" stroke="#c98aa2" stroke-width="0.8"/>')
add('<circle cx="0" cy="0" r="61" fill="none" stroke="#f6e3ea" stroke-opacity="0.35" stroke-dasharray="2 2" stroke-width="0.5"/>')
add('<text x="30" y="46" fill="#f6e3ea" fill-opacity="0.6" font-size="3.2" text-anchor="middle">el jardín de hoy (61 m)</text>')
# Arroyo
pts=[(-78,110),(-80,70),(-72,40),(-76,10),(-68,-20),(-74,-60),(-70,-110)]
d='M'+' '.join(f'{x},{-z}' for x,z in pts)
add(f'<path d="{d}" fill="none" stroke="#7fa6c9" stroke-width="3.2" stroke-linecap="round" opacity="0.85" clip-path="url(#mundo)"/>')
# Sendero anillo
add('<circle cx="0" cy="0" r="62" fill="none" stroke="#e8d3b0" stroke-opacity="0.7" stroke-width="1"/>'.replace('r="62"','r="64"'))
# Senderos de hoy
for path in [[(-7,35),(-3,33),(1,31),(0,26),(-1,22),(2,16),(0,13),(0,10)],[(-5,-4),(-7,-8),(-6,-14),(-2,-17),(1,-20),(0,-23)],[(-10,47),(-10,43)]]:
    add('<polyline points="'+' '.join(f'{x},{-z}' for x,z in path)+'" fill="none" stroke="#e8d3b0" stroke-width="1.6"/>')
# Senderos nuevos: casita a la avenida, y radios a los lugares del borde
for path in [[(-45,0),(-25,4),(-6,3)],[(-45,0),(-30,20),(-12,34)],[(-45,0),(-64,0)],[(0,-31),(0,-64)],[(0,-64),(0,-100)],[(-6,40),(-5,64),(-5,95)],[(64,0),(75,15)],[(-35,70),(-28,58)],[(50,55),(45,45)],[(55,-20),(62,-10)],[(50,-70),(45,-47)],[(-55,-60),(-45,-46)],[(-15,-70),(-12,-62)]]:
    add('<polyline points="'+' '.join(f'{x},{-z}' for x,z in path)+'" fill="none" stroke="#e8d3b0" stroke-width="1.2" stroke-dasharray="2 1.2"/>')
def place(x,z,r,color,name,sub,new=True,dy=0):
    add(f'<circle cx="{x}" cy="{-z}" r="{r}" fill="{color}" fill-opacity="{0.55 if new else 0.35}" stroke="{color}" stroke-width="0.6"/>')
    add(f'<text x="{x}" y="{-z+dy}" fill="#fff3f7" font-size="4" text-anchor="middle" font-weight="bold">{name}</text>')
    if sub: add(f'<text x="{x}" y="{-z+dy+4.4}" fill="#f6e3ea" font-size="2.8" text-anchor="middle">{sub}</text>')
# De siempre
place(0,3,7.5,'#ffd68c','Claro de la luna','el baile',False)
place(-10,38,8,'#c98aa2','La feria','los juegos · banco',False)
place(0,-31,6,'#a8c0d8','La fuente','banco',False)
# Nuevos
place(-45,0,11,'#f0a8c4','♡ La casita','aquí empiezan · columpio · buzón')
place(-35,70,16,'#e9c46a','El prado de las flores','correr · círculo de hongos (saltar)')
place(-72,15,6,'#7fa6c9','Islita del sauce','piedras para cruzar (saltar)',dy=-1)
place(-55,-60,12,'#b07fd0','El bosque de los hongos','rebotar · nido (saltar)')
place(50,55,13,'#e77f9b','El jardín secreto','laberinto · puerta de hiedra (llamar)')
place(55,-20,9,'#8ec5c1','El laguito del puente','patitos · botellitas')
place(75,15,7,'#9c7b5b','El árbol viejo','ardilla (llamar)')
place(50,-70,10,'#5e7a6a','El pinar del búho','de noche (llamar)')
place(-15,-70,5,'#8a9a6a','El tronco caído','caminar por arriba (saltar)')
place(0,-100,7,'#d8c3e8','El mirador','el borde: mar de niebla',dy=-2)
place(-5,95,9,'#ffe7a0','Campo de luciérnagas','el borde: de noche',dy=-1)
# Rosa de los vientos y leyenda
add('<text x="118" y="-118" fill="#f6e3ea" font-size="4" text-anchor="middle">N ↑</text>')
add('<g font-size="3" fill="#f6e3ea"><text x="-126" y="116">— sendero · - - - sendero nuevo · azul: arroyo</text><text x="-126" y="121">círculos claros: lugares de siempre · fuertes: nuevos</text><text x="-126" y="126">radio para caminar: 110 m (antes 61) · niebla a ~80 m</text></g>')
add('</svg>')
open(__file__.replace('.py','.svg'),'w').write('\n'.join(out))
