"""Portrait edit of Moodm Replay, authored typography; illustrative statistics."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import subprocess

OUT = Path(__file__).resolve().parents[1] / 'public/media/features-v3'
W, H, FPS, DURATION = 1080, 1920, 24, 20
PAPER, MUTED = '#e9e5de', '#929b9e'
def font(size, serif=False):
    return ImageFont.truetype('C:/Windows/Fonts/georgia.ttf' if serif else 'C:/Windows/Fonts/segoeui.ttf', size)
fonts = {(n,s):font(n,s) for n in [22,28,32,40,52,64,80,112,156,210] for s in [False,True]}
def ease(x): return 1-(1-max(0,min(1,x)))**4

proc = subprocess.Popen(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-an','-c:v','libx264','-preset','fast','-crf','20','-pix_fmt','yuv420p','-movflags','+faststart',str(OUT/'replay-portrait.mp4')],stdin=subprocess.PIPE)
for frame in range(FPS*DURATION):
    t=frame/FPS; chapter=min(4,int(t/4)); local=t%4; p=ease(local/1.4)
    im=Image.new('RGB',(W,H),'#0b0d0e'); d=ImageDraw.Draw(im)
    def text(x,y,value,size=32,color=PAPER,serif=False):
        d.text((x,y),value,font=fonts[size,serif],fill=color)
    def center(y,value,size=80,color=PAPER,serif=False):
        width=d.textlength(value,font=fonts[size,serif]); text((W-width)/2,y,value,size,color,serif)
    text(76,78,'moodm.',52); text(745,103,'REPLAY / 26',22,MUTED)
    d.line((76,183,1004,183),fill='#303638',width=2)
    text(76,241,f'0{chapter+1} / TU HISTORIA MUSICAL',22,MUTED)
    if chapter==0:
        center(470+int(40*(1-p)),'Todo lo que',112,serif=True)
        center(615+int(40*(1-p)),'escuchaste.',112,serif=True)
        center(950,'Vuelve a ti.',64,MUTED,True)
        center(1280,'Replay ’26',112,serif=True)
    elif chapter==1:
        center(450,'Cada minuto.',80,serif=True)
        center(665,f'{int(12890*p):,}'.replace(',','.'),210)
        center(955,'MINUTOS CON TU MÚSICA',28,MUTED)
        center(1240,'Tu mes. Tu año.',64,serif=True)
        center(1330,'Tu forma de escuchar.',52,MUTED,True)
    elif chapter==2:
        center(430,'Los que siempre',80,serif=True)
        center(530,'vuelven.',80,serif=True)
        for j,(name,n) in enumerate([('A$AP Rocky','01'),('Lana Del Rey','02'),('The Marías','03')]):
            y=790+j*180+int(30*(1-ease((local-j*.15)/.8)))
            text(85,y,n,28,MUTED); text(180,y-15,name,64,serif=True)
            d.line((85,y+105,995,y+105),fill='#343a3b',width=2)
    elif chapter==3:
        center(425,'Tu ritmo,',112,serif=True); center(565,'a través del año.',80,serif=True)
        heights=[120,160,145,230,270,325,390,475,420,360,290,240]
        for j,height in enumerate(heights):
            x=82+j*77; rise=height*ease((local-j*.04)/1.3)
            d.rounded_rectangle((x,1320-rise,x+48,1320),radius=8,fill=PAPER if j==7 else '#5c696e')
        text(82,1360,'ENE',22,MUTED); text(477,1360,'JUN',22,MUTED); text(925,1360,'DIC',22,MUTED)
    else:
        center(525,'Replay ’26',156,serif=True)
        center(800,'Una historia que',64,MUTED,True); center(900,'solo puede ser tuya.',64,MUTED,True)
        center(1290,'Descúbrela en Moodm.',40)
    d.line((76,1695,1004,1695),fill='#303638',width=2)
    d.line((76,1695,76+928*(t/DURATION),1695),fill=PAPER,width=3)
    text(76,1758,'DEMOSTRACIÓN / DATOS DE EJEMPLO',22,MUTED)
    # Editorial dip separates chapters; identical black at both loop boundaries.
    opacity=min(1,local/.28,(4-local)/.28)
    im=Image.blend(Image.new('RGB',(W,H),'#0b0d0e'),im,max(0,opacity))
    if frame==FPS*2: im.save(OUT/'replay-portrait.jpg',quality=92)
    proc.stdin.write(im.tobytes())
proc.stdin.close()
if proc.wait()!=0: raise RuntimeError('Replay portrait render failed')
print('Rendered replay-portrait: 1080x1920 / 24fps / 20s')
