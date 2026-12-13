"""Make the tileable room materials. Dependencies: numpy, scipy and Pillow."""
import numpy as np
from scipy.ndimage import map_coordinates
from PIL import Image
import os

rng=np.random.default_rng(228)
out='src/assets/'
os.makedirs(out,exist_ok=True)
def field(w,h,u=None,v=None):
    return map_coordinates(rng.standard_normal((h,w)).astype('f'),[(Y if v is None else v)*h,(X if u is None else u)*w],order=3,mode='grid-wrap')
def save(name,img,q=94):
    Image.fromarray(np.clip(img,0,255).astype(np.uint8)).save(out+name+'.jpg',quality=q,subsampling=0)
def size(n):
    global X,Y
    Y,X=np.mgrid[:n,:n].astype('f')/n

size(1024)
fibres=field(5,7)*6+field(12,12)*3+field(21,23)*3+field(45,46)*3+field(96,97)*2+field(190,190)*2.2+field(444,444)*2.6
micro=rng.normal(0,3,X.shape)
# mottled paint and pinholes
pin=np.minimum(field(300,300)+1.9,0)*21
save('plaster',188+fibres+micro+pin)
save('alloy',213+fibres*.38+micro+field(19,990)*5+field(44,670)*3+pin*.65)
size(2048)
rows=16
row=np.floor(rows*Y).astype(int)
x=X+rng.uniform(0,1,(rows,))[row]
tx=(x*2)%1
ty=(Y*rows)%1
# A slight varnish bevel and asymmetric seam around each stave
rimX=np.minimum(tx,1-tx)*1024
rimY=np.minimum(ty,1-ty)*128
edge=np.minimum(rimX,rimY)
joints=-76*np.exp(-(edge/1.25)**2)-12*np.exp(-edge/5)+15*np.exp(-((rimY-2.6)/1.4)**2)*(ty<.5)
rngid=row*2+np.floor(x*2).astype(int)%2
tone=rng.normal(0,13,rows*2)[rngid]
knotx=tx-rng.uniform(.1,.9,rows*2)[rngid]
knoty=ty-rng.uniform(-1.7,2.7,rows*2)[rngid]
dist=np.sqrt(knotx**2*13+knoty**2*.46)
curve=ty+.56*knoty*np.exp(-dist**2*14)+field(2,10)*.076+field(6,36)*.041+field(28,42)*.008
grain=(row+curve)/rows
g=field(3,96,X,grain)*6+field(9,180,X,grain)*6+field(9,350,X,grain)*3+field(13,890,X,grain)*4
grainline=np.sin(curve*46+g*.095)
t=155+tone+(field(8,1024,X,grain)+field(22,1696,X,grain))*5+g+joints+grainline*2-7*np.exp(-((grainline+.95)/.2)**2)-43*np.exp(-dist*dist*110)+rng.normal(0,2.8,X.shape)
wood=np.stack([t*1.12+11,t*.78-9,t*.48-5],2)
save('walnut',wood)
