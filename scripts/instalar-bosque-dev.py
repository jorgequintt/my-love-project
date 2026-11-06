# Pone el bosque generado como mundo de desarrollo de la rama (server/data/world.json), con una versión nueva.
# Uso: python3 scripts/instalar-bosque-dev.py <bosque.json>   (con el servidor de desarrollo apagado)
import json, sys, time
d = json.load(open(sys.argv[1]))
old = json.load(open('server/data/world.json'))
d['revision'] = max(old.get('revision', 0), d.get('revision', 0)) + 1
d['updatedAt'] = int(time.time() * 1000)
json.dump(d, open('server/data/world.json', 'w'))
print('versión', d['revision'])
