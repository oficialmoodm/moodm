"""Reproducible Moodm motion studies. No account data, AI imagery or stock footage.
Run: python scripts/render-feature-films.py
Each film is a designed demonstration, not a recording of a live account.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import subprocess, math, json
from concurrent.futures import ThreadPoolExecutor

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/media/features-v3'
OUT.mkdir(parents=True, exist_ok=True)
W, H, FPS, SECONDS = 1280, 720, 24, 12
INK, MUTED, PAPER = '#111416', '#919a9e', '#e9e5de'
SPECS = {
 'experiencia': ('Tu música, en primer plano.', 'Reproducción', ['Elige una canción', 'Controla tu escucha', 'Continúa a tu ritmo']),
 'widget': ('Toda tu música. Menos espacio.', 'Widget', ['Siempre a mano', 'Ajusta el volumen', 'Vuelve a tu música']),
 'letras': ('Sigue cada palabra.', 'Letras', ['Encuentra la letra', 'Sigue la línea activa', 'Lee a tu ritmo']),
 'biblioteca': ('Un archivo que habla de ti.', 'Biblioteca', ['Recorre tu colección', 'Filtra por artista', 'Encuentra tu siguiente canción']),
 'estadisticas': ('Escuchar también deja huella.', 'Estadísticas', ['Elige un periodo', 'Descubre tu ritmo', 'Conoce tus artistas']),
 'playlists': ('Dale un lugar a cada canción.', 'Playlists', ['Crea una colección', 'Añade tus canciones', 'Hazla tuya']),
 'replay': ('Tu música tiene una historia.', 'Replay', ['Tu año en minutos', 'Tus artistas esenciales', 'Vuelve a tus momentos']),
 'social': ('Tu identidad, en música.', 'Social', ['Encuentra personas', 'Explora su perfil', 'Decide qué compartir']),
 'moodm-dj': ('Una sesión para tu momento.', 'Moodm DJ', ['Describe el ambiente', 'Explora la selección', 'Prepara tu sesión']),
 'replay-intelligence': ('Encuentra el hilo de tu año.', 'Replay Intelligence', ['Observa tus hábitos', 'Recorre tus meses', 'Descubre conexiones']),
 'lyrics-intelligence': ('Escucha. Lee. Comprende.', 'Pronunciación', ['Lee la línea original', 'Consulta la traducción', 'Practica la pronunciación']),
 'descubrimiento-inteligente': ('Tu próxima conexión musical.', 'Descubrimiento', ['Parte de un artista', 'Explora afinidades', 'Abre nuevos caminos']),
 'biblioteca-inteligente': ('Cada canción, en su sitio.', 'Organización', ['Revisa tus archivos', 'Comprueba los metadatos', 'Organiza tu colección']),
}
def font(size, serif=False):
 return ImageFont.truetype('C:/Windows/Fonts/georgia.ttf' if serif else 'C:/Windows/Fonts/segoeui.ttf', size)
FONTS = {(s,b): font(s,b) for s in [14,16,18,20,22,26,30,36,44,56,68,96] for b in [False,True]}
def ease(x):
 return 1-(1-max(0,min(1,x)))**4
def render(slug):
 title, section, steps = SPECS[slug]
 proc = subprocess.Popen(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-an','-c:v','libx264','-preset','fast','-crf','20','-pix_fmt','yuv420p','-movflags','+faststart',str(OUT / f'{slug}.mp4')],stdin=subprocess.PIPE)
 for frame in range(FPS*SECONDS):
  t=frame/FPS; scene=min(2,int(t/4)); p=ease((t%4)/1.2)
  im=Image.new('RGB',(W,H),'#0b0d0e'); d=ImageDraw.Draw(im)
  def text(x,y,s,size=20,color=PAPER,serif=False): d.text((x,y),s,font=FONTS[size,serif],fill=color)
  def box(x,y,w,h,fill='#1a1e20',r=18): d.rounded_rectangle((x,y,x+w,y+h),radius=r,fill=fill)
  def line(x,y,w,color='#303639'): d.line((x,y,x+w,y),fill=color,width=1)
  def row(y,n,name,sub,value='',active=False):
   if active: box(390,y-8,790,66,'#292f31',12)
   text(410,y+4,f'{n:02}',18,MUTED); text(465,y,name,22); text(465,y+30,sub,14,MUTED); text(1060,y+14,value,18)
   line(410,y+60,740)
  text(52,30,'moodm.',30); text(870,42,'ESTUDIO DE MOVIMIENTO  /  '+section.upper(),14,MUTED)
  line(52,88,1176)
  text(52,126,f'0{scene+1} / {section.upper()}',16,MUTED)
  # Consistent editorial sidebar; each film has its own choreography and content.
  words=title.split(); a=[]; cur=''
  for w in words:
   if len(cur+' '+w)>19: a.append(cur); cur=w
   else: cur=(cur+' '+w).strip()
  a.append(cur)
  for j,s in enumerate(a): text(52,185+j*53+int(16*(1-p)),s,44,serif=True)
  text(52,500,steps[scene],18)
  for j in range(3): box(52+j*83,551,70,3,PAPER if j==scene else '#353b3d',1)
  text(52,646,'DEMOSTRACIÓN · DATOS DE EJEMPLO',14,MUTED)
  box(370,122,858,490,'#131719',24)
  text(405,147,section,26); text(1060,157,'moodm',16,MUTED)
  line(405,193,785)
  if slug in ['experiencia','widget']:
   small=slug=='widget'; width=620 if small else 740; x=430 if small else 405; y=278 if small else 226
   box(x,y,width,190,'#252b2d',22)
   text(x+28,y+25,'AHORA ESCUCHANDO',14,MUTED)
   text(x+28,y+59,['Sundress','L$D','Goldie'][scene],36)
   text(x+28,y+112,'A$AP Rocky',20,MUTED)
   cx=x+width-110; d.ellipse((cx,y+56,cx+56,y+112),fill=PAPER)
   d.rectangle((cx+20,y+73,cx+24,y+95),fill=INK); d.rectangle((cx+32,y+73,cx+36,y+95),fill=INK)
   line(x+28,y+160,width-56); d.line((x+28,y+160,x+28+(width-56)*(0.15+t/20),y+160),fill=PAPER,width=3)
   text(x,y+224,'Volumen de música' if small else 'Tu escucha continúa',20,MUTED)
   box(x+270,y+232,250,4,'#363d40',2); box(x+270,y+232,int(70+140*p),4,PAPER,2)
  elif slug in ['letras','lyrics-intelligence']:
   lines=['Every moment has a sound.','Music brings us back again.','Keep this feeling close.']
   for j,s in enumerate(lines):
    y=242+j*98-int(8*p if j==scene else 0)
    text(410,y,s,30,PAPER if j==scene else '#626b70',True)
    if j==scene:
     sub=['Cada momento tiene un sonido.','La música nos trae de vuelta.','Conserva esta sensación.'][j]
     if slug=='lyrics-intelligence': sub=['Évri móument jas a sáund.','Miúsik brings as bak aguén.','Kip dis fíling clóus.'][j]
     text(414,y+48,sub,20,MUTED)
   text(410,555,'Texto original creado para esta demostración',14,MUTED)
  elif slug in ['estadisticas','replay-intelligence']:
   text(410,217,'ÚLTIMOS 7 DÍAS' if scene==0 else 'TU RITMO DE ESCUCHA',14,MUTED)
   text(410,249,'36 h 33 min',44); text(911,267,'7 días con música',20,MUTED)
   heights=[62,94,51,146,186,132,108]
   for j,h in enumerate(heights):
    x=415+j*108; box(x,520-int(h*p),72,max(2,int(h*p)),PAPER if j==4 else '#68777c',8)
    text(x+16,541,['L','M','X','J','V','S','D'][j],18,MUTED)
  elif slug=='replay':
   text(410,225,'REPLAY / 2026',18,MUTED)
   text(410,280,[f'{int(12890*p):,}','A$AP Rocky','Tu año. Tu música.'][scene],68 if scene<2 else 56,serif=True)
   text(412,382,['minutos de música','Tu artista más escuchado','Un mes. Un año. Una historia.'][scene],26,MUTED)
   text(412,505,['Cada escucha cuenta.','Las canciones que vuelven a ti.','Descubre tu Replay en Moodm.'][scene],22)
  elif slug in ['biblioteca','biblioteca-inteligente']:
   box(408,217,768,48,'#242b2e',12); text(430,227,'Buscar en tu biblioteca' if scene==0 else 'A$AP Rocky',20,MUTED)
   for j,(name,album) in enumerate([('Sundress','Sundress'),('L$D','AT.LONG.LAST.A$AP'),('Goldie','LONG.LIVE.A$AP'),('Peso','LIVE.LOVE.A$AP')]):
    row(291+j*70,j+1,name,album,'3:24',j==scene)
  elif slug=='playlists':
   for j,name in enumerate(['After hours','On repeat','Mi archivo']):
    x=410+j*258; y=238+int((1-ease((t%4)-j*.12))*25)
    box(x,y,236,242,'#252c30' if j!=scene else '#3d494e',16)
    text(x+20,y+24,f'VOL. 0{j+1}',16,MUTED); text(x+20,y+126,name,26,serif=True)
    text(x+20,y+190,f'{[12,24,38][j]} canciones',18,MUTED)
   text(410,531,['Nueva colección','Canción añadida a On repeat','Tu colección está lista'][scene],22)
  elif slug=='social':
   text(410,224,'PERFILES / COMUNIDAD',14,MUTED)
   for j,name in enumerate(['Alex','Mar','Dani']):
    x=410+j*258; box(x,270,236,230,'#222a2d',18)
    d.ellipse((x+78,292,x+150,364),fill='#738085'); text(x+99,303,name[0],36,INK)
    text(x+24,389,name,30); text(x+24,443,'Explorar perfil' if j!=scene else 'Perfil seleccionado',16,MUTED)
   text(410,544,'Tú decides qué compartir.',22)
  elif slug=='moodm-dj':
   box(410,225,760,66,'#262f32',14); text(434,245,'Una sesión tranquila para la noche',26)
   for j,name in enumerate(['Sundress','L$D','Peso']): row(323+j*75,j+1,name,'Selección de ejemplo',f'0{j+1}',j==scene)
  else:
   text(410,223,'EXPLORAR ARTISTAS',16,MUTED)
   for j,name in enumerate(['A$AP Rocky','Kendrick Lamar','Tyler, The Creator']): row(293+j*84,j+1,name,'Abrir artista · canciones y álbumes','→',j==scene)
  # Dissolve through black at the seam, gentle title entrance per chapter.
  fade=min(1,t/.35,(SECONDS-t)/.45)
  if fade<1: im=Image.blend(Image.new('RGB',im.size,'#0b0d0e'),im,max(0,fade))
  if frame==FPS*3: im.save(OUT/f'{slug}.jpg',quality=92)
  proc.stdin.write(im.tobytes())
 proc.stdin.close()
 if proc.wait()!=0: raise RuntimeError(slug)
 print('Rendered '+slug,flush=True)
 return {'slug':slug,'title':section,'duration':SECONDS,'width':W,'height':H,'fps':FPS,'kind':'Illustrated UI demonstration'}
if __name__=='__main__':
 with ThreadPoolExecutor(max_workers=2) as pool: manifest=list(pool.map(render,SPECS))
 (OUT/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
