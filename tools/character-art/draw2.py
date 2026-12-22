import math
import draw
from draw import *
def happy(c,x,y,col=K): c.px([(x,y+1),(x+1,y),(x+2,y),(x+3,y+1)],col)

# panda: munches bamboo down to nothing
def panda(b=0,chew=0,mode='n'):
    bk,sh=h('26262E'),h('D9DEE8');c=C()
    c.e(2,2,10,10,bk);c.e(3,4,28,27,W);c.mirror();c.outline()
    c.e(7,11,13,18,bk);c.e(18,11,24,18,bk)
    if mode=='happy': happy(c,9,14,W);happy(c,19,14,W)
    elif mode=='blink': c.r(9,15,12,15,W);c.r(19,15,22,15,W)
    else:
        for x in(10,19): c.r(x,13,x+2,15,W);c.r(x+(1 if x==10 else 0),14,x+(2 if x==10 else 1),15,K)
    c.r(14,18,17,19,K)
    c.r(5,20,7,21,h('FFB3C6'));c.r(24,20,26,21,h('FFB3C6'))
    if chew==1: c.r(13,22,18,24,h('8E1230'))
    elif mode=='happy': c.px([(12,21),(19,21)],K);c.r(13,22,18,22,K);c.r(14,23,17,23,h('FF4D7A'))
    else: c.px([(15,20),(16,20),(13,21),(14,22),(15,21),(16,21),(17,22),(18,21)],K)
    if b:
        g,d,l=h('6CC644'),h('3B8A2A'),h('A6E36B')
        c.r(15,22,15+b,25,K);c.r(15,23,14+b,24,g);c.r(15,23,14+b,23,l)
        for x in range(18,15+b,5): c.r(x,23,x,24,d)
        if b>13: c.px([(26,21),(27,20),(28,19),(27,21),(28,20),(26,22)],d)
    return c.im
save('panda',[(panda(16),500),(panda(16,0,'blink'),130),(panda(16),250)]+[(panda(b,i%2),170) for i,b in enumerate((15,13,12,10,9,7,5,3,1))]+[(panda(0,0,'blink'),200),(panda(0,0,'happy'),900)])

# dino: tiny arms, big fire
def dino(mode='n',arm=0,fire=0,step=0,dx=0):
    g,d,b,sp=h('5BC46B'),h('2F8A4A'),h('D8F2A0'),h('FF9A3D');c=C()
    c.p([(1,17),(1,20),(8,27),(16,27),(14,18),(8,21)],g)      # tail
    c.e(6,13,19,28,g);c.r(11,8,18,20,g);c.e(9,2,23,13,g);c.r(10,8,14,17,g)
    c.r(17,5,24,10,g)
    if mode=='roar': c.r(15,11,22,13,g)
    else: c.r(15,10,24,12,g)
    c.e(12,15,19,27,b)
    c.r(8,26,11,29-step,g);c.r(15,26,18,28+step,g);c.r(8,29-step,13,30-step,d);c.r(15,28+step,20,29+step,d)
    for x,y in((9,3),(8,8),(8,13),(5,18)): c.p([(x,y),(x-3,y+1),(x,y+4)],sp)
    c.r(18,17+arm,22,18+arm,g);c.px([(22,19+arm)],g)
    c.outline()
    c.r(16,4,18,7,W);c.r(17,5,18,7,K)
    if mode=='roar':
        c.r(17,9,24,10,h('8E1230'));c.px([(18,9),(20,9),(22,9),(24,9)],W);c.l([(15,2),(18,3)],K)
    elif mode=='shy': c.r(16,4,18,7,g);c.px([(16,6),(17,5),(18,6)],K);c.r(15,9,16,9,h('FF8FA8'));c.l([(18,10),(23,10)],K)
    else: c.l([(18,10),(24,10)],K);c.px([(19,11),(22,11)],W)
    c.px([(23,6)],d)
    if fire:
        R,O,Y=h('FF3B1F'),h('FF9A1F'),h('FFE93B')
        if fire==1: c.r(26,9,28,10,O);c.px([(29,9)],R)
        else:
            f=fire%2
            c.p([(25,9),(31,4+f),(31,15-f)],R);c.p([(25,9),(31,6+f),(31,13-f)],O);c.p([(25,9),(30,8),(31,11)],Y)
    if fire==9: pass
    return c.im
def smoke(im):
    c=C();c.im.alpha_composite(im);q=h('C9CEDA')
    c.d.ellipse((26,5,29,8),outline=q);c.px([(30,3),(26,2)],q);return c.im
save('dino',[(dino(),350),(dino(arm=1),150),(dino(),150),(dino(arm=1),150),(dino(step=1),200),(dino(step=0),200),(dino(step=1),200),(dino('roar',fire=1),160)]+[(dino('roar',arm=i%2,fire=2+i%2),110) for i in range(8)]+[(smoke(dino()),350),(dino('shy'),700)])

# shark: a fin glides by... then CHOMP
def shark(fin=None,up=None,mouth=0,ph=0,splash=0):
    s,d,be=h('6F8FB8'),h('46658F'),h('EAF2FA');c=C()
    if fin is not None: c.p([(fin,27),(fin+7,27),(fin+7,16),(fin+4,18)],s);c.outline()
    if up is not None:
        y=up
        c.p([(15,y),(16,y),(20,y+7),(11,y+7)],d)
        c.e(5,4+y,26,34+y,s);c.outline()
        c.e(8,14+y,23,36+y,be)
        for x in(8,20): c.r(x,10+y,x+3,13+y,W);c.r(x+1,11+y,x+2,13+y,K)
        c.l([(8,9+y),(11,10+y)],K);c.l([(23,9+y),(20,10+y)],K)
        if mouth:
            c.e(9,16+y,22,25+y,K);c.e(10,17+y,21,24+y,h('B3203A'))
            for x in(11,14,17,20): c.px([(x,17+y),(x,18+y),(x-1,17+y),(x,24+y)],W)
        else:
            c.r(10,19+y,21,20+y,W);c.r(9,18+y,22,18+y,K);c.r(10,21+y,21,21+y,K)
            for x in(12,15,18): c.px([(x,19+y),(x,20+y)],K)
            c.px([(8,17+y),(23,17+y)],K)
    a,b,l=h('0B84F3'),h('3FA0FF'),h('BFE4FF')
    c.r(0,27,31,31,a);c.r(0,26,31,28,b)
    for x in range(32):
        k=(x+ph*2)%8
        c.px([(x,25 if k<4 else 26)],l)
        if k<4:c.px([(x,26)],b)
    for x in range(ph,32,9): c.r(x,30,x+3,30,b)
    if splash: c.px([(3,17),(1,14),(6,15),(28,17),(30,14),(25,15),(4,20),(27,20),(2,19),(29,19)] if splash==1 else [(1,18),(3,20),(30,18),(28,20)],W)
    return c.im
save('shark',[(shark(up=1,ph=0),500),(shark(up=1,mouth=1,ph=1),150),(shark(up=1,ph=2),130),(shark(up=1,mouth=1,ph=3),150),(shark(up=1,ph=0),400),(shark(up=14,ph=1),130),(shark(ph=2),200)]+[(shark(x,ph=i%4),110) for i,x in enumerate(range(-6,32,4))]+[(shark(ph=1),350),(shark(up=14,ph=2,splash=1),90),(shark(up=1,mouth=1,ph=3,splash=1),220),(shark(up=1,ph=0,splash=2),130)])

# unicorn: horn charges up, rainbow bursts out
RB=['FF4B5C','FF9A3D','FFE24D','5ED36A','4AA8FF','A66BFF']
def uni(mode='n',glow=0,rb=0,sh=0):
    w,s,pk=h('FFFFFF'),h('D9D4F2'),h('FFB3D1');c=C()
    c.p([(8,7),(7,13),(12,11)],w);c.p([(23,7),(24,13),(19,11)],w)
    c.e(8,8,23,24,w);c.e(9,17,22,29,pk);c.r(9,14,22,21,w)
    c.p([(15,0),(16,0),(18,9),(13,9)],h('FFF3A0') if glow else h('FFC93B'))
    mc=[h(x) for x in RB]
    for i in range(6):  # mane locks
        c.r(4-(i%2),9+i*3,7,11+i*3,mc[(i+sh)%6]);c.r(24,9+i*3,27+(i%2),11+i*3,mc[(i+sh+3)%6])
    c.r(12,8,14,11,mc[sh%6]);c.r(15,8,17,12,mc[(sh+5)%6]);c.r(18,8,19,10,mc[(sh+4)%6])
    c.outline();c.px([(14,6),(15,5),(16,4),(15,7),(16,6),(17,5)],h('E08A1E'))
    c.px([(12,24),(19,24)],h('B04A78'));
    if mode=='happy':
        happy(c,9,15);happy(c,19,15);c.r(14,25,17,25,K);c.r(14,26,17,27,h('E0356F'))
    elif mode=='wink': c.r(10,14,12,17,K);c.px([(10,14)],W);c.r(19,16,22,16,K);c.l([(14,26),(17,26)],K)
    else:
        for x in(10,19): c.r(x,14,x+2,17,K);c.px([(x,14)],W)
        c.l([(14,26),(17,26)],K)
    n=C()
    if rb:
        for i,x in enumerate(mc):
            r=17-i; n.d.arc((15-r,18-r,16+r,18+r),180,180+rb,fill=x,width=2)
    n.im.alpha_composite(c.im)
    if glow:
        y=h('FFE93B');P=[[(10,2),(21,3),(12,5)],[(9,4),(20,1),(22,5),(12,0)]][glow%2]
        for x,yy in P: n.px([(x,yy),(x-1,yy),(x+1,yy),(x,yy-1),(x,yy+1)],y)
    return n.im
save('unicorn',[(uni(),500),(uni('wink'),250),(uni(),300)]+[(uni('n',1+i%2),130) for i in range(4)]+[(uni('happy',1+i%2,r,i),130) for i,r in enumerate((45,90,135,180,180,180,180,180,180,180))]+[(uni('happy'),300)])

# bee: buzzes to a flower and falls in love
def bee(x,y,wg,flip=0,love=0,pollen=0):
    ye,wn=h('FFD02E'),h('D5F0FF');c=C()
    if wg: c.e(5,1,9,9,wn);c.e(9,0,13,8,wn)
    else: c.e(1,4,7,8,wn);c.e(6,3,13,7,wn)
    c.p([(0,13),(4,11),(4,15)],K)
    c.e(2,7,19,19,ye);c.outline()
    for sx in(5,9): 
        for yy in range(7,20):
            for xx in(sx,sx+1):
                if c.im.getpixel((xx,yy))==ye: c.px([(xx,yy)],K)
    c.px([(15,6),(16,5),(17,4),(18,7),(19,6),(20,5)],K)
    if love: c.art(13,10,HEART,{'X':h('FF2E93')});c.art(17,10,HEART,{'X':h('FF2E93')})
    else: c.r(13,10,14,12,K);c.r(17,10,18,12,K);c.px([(13,10),(17,10)],W)
    c.px([(14,15),(15,16),(16,16),(17,15)],K);c.px([(12,14),(19,14)],h('FF8F6B'))
    im=c.im.transpose(Image.FLIP_LEFT_RIGHT) if flip else c.im
    n=C();gr=h('3FA535')
    n.r(25,25,25,31,gr);n.px([(24,29),(23,28),(26,28),(27,27)],gr)
    pt=h('FF6FA8')
    n.r(24,18,26,20,pt);n.r(24,24,26,26,pt);n.r(21,21,23,23,pt);n.r(27,21,29,23,pt);n.px([(23,20),(27,20),(23,24),(27,24)],pt);n.r(24,21,26,23,h('FFE24D'))
    t=Image.new('RGBA',(32,32),(0,0,0,0));t.paste(im,(x-(11 if flip else 0),y));n.im.alpha_composite(t)
    if love:
        for hx,hy in([(24,10-love),(28,14-love)]): n.art(hx,hy,HEART,{'X':h('FF2E93')})
    return n.im
path=[(-14,2),(-9,4),(-4,7),(1,9),(5,8),(8,4),(9,0),(5,-1),(0,0),(-1,4),(1,8),(3,10)]
save('bee',[(bee(3,10+(i//2)%2,i%2,love=1+i),130) for i in range(8)]+[(bee(3-i*4,10-i*2,i%2),100) for i in range(1,6)]+[(bee(x,y,i%2),110) for i,(x,y) in enumerate(path)])

# cactus: gets a balloon. for a moment.
def cactus(mode='n',sway=0,bal=None,pop=0,fl=0):
    g,d,l=h('3DAA5C'),h('24793F'),h('8FE08A');c=C();s=sway
    c.e(9+s,6,22+s,16,g);c.r(9+s,11,22+s,25,g)
    a=1 if s>0 else 0;b=1 if s<0 else 0
    c.r(4+s,16,9+s,18,g);c.r(3+s,11-a*2,5+s,18,g)
    c.r(22+s,18,27+s,20,g);c.r(26+s,13-b*2,28+s,20,g)
    c.outline();
    for x in(12,19): c.r(x+s,8,x+s,10,d);c.r(x+s,21,x+s,23,d)
    c.px([(15+s,7),(10+s,13),(21+s,12),(4+s,13),(27+s,16),(16+s,22),(10+s,20)],l)
    t,td=h('D9703A'),h('A34A20')
    c.r(8,20,23,27,K);c.r(9,21,22,23,t);c.r(10,24,21,26,td);c.d.rectangle((0,28,31,31),fill=(0,0,0,0))
    if fl:
        p=h('FF6FA8');c.r(14+s,2,17+s,5,p);c.r(13+s,3,18+s,4,p);c.r(15+s,3,16+s,4,h('FFE24D'))
    if mode=='shock':
        for x in(11,17): c.r(x,12,x+3,16,W);c.r(x+1,13,x+2,14,K)
        c.r(15,18,16,20,K)
    elif mode=='sad':
        for x in(12,18): c.r(x,14,x+1,16,K)
        c.px([(14,20),(15,19),(16,19),(17,20)],K);c.r(11,17,11,19,h('7FD0FF'))
    elif mode=='happy': happy(c,11+s,13);happy(c,17+s,13);c.r(14+s,17,17+s,17,K);c.r(15+s,18,16+s,18,h('FF4D7A'))
    else:
        for x in(12,18): c.r(x+s,13,x+1+s,15,K);c.px([(x+s,13)],W)
        c.px([(14+s,17),(17+s,17)],K);c.r(15+s,18,16+s,18,K)
    c.px([(10+s,17),(21+s,17)],h('FF8FA8'))
    m=Image.new('RGBA',(32,32),(0,0,0,0));m.paste(c.im,(0,4));c.im=m;c.d=ImageDraw.Draw(m)
    if bal is not None:
        y=bal;r=h('FF3B4E');n=C();n.e(12,y,19,y+7,r);n.px([(15,y+8),(16,y+8)],r);n.outline();n.r(13,y+2,14,y+3,h('FFC2C8'));c.im.alpha_composite(n.im);pass
    if pop:
        for i in range(8):
            q=i*math.pi/4;R0,R1=(2,5) if pop==1 else (5,7)
            c.l([(15.5+R0*math.cos(q)*1.6,4+R0*math.sin(q)),(15.5+R1*math.cos(q)*1.6,4+R1*math.sin(q))],h('FF3B4E') if i%2 else h('FFE93B'))
    return c.im
save('cactus',[(cactus('happy',s),220) for s in(0,1,0,-1,0,1,0,-1)]+[(cactus('n',0,b),170) for b in(-7,-5,-3,-1,0)]+[(cactus('shock',0,None,1),110),(cactus('shock',0,None,2),110),(cactus('shock'),450),(cactus('sad'),900),(cactus('n',fl=1),350),(cactus('happy',fl=1),700)])

# pizza: somebody takes a bite
def pizza(mode='n',drip=0,bite=0,dy=0):
    ch,cr,dk,pe=h('FFD24A'),h('D98A3D'),h('A85F22'),h('D9342B');c=C()
    c.p([(4,9),(27,9),(16,30),(15,30)],ch);
    c.r(8,17,9,19+drip,ch);c.r(21,20,22,21+drip,ch)
    c.e(1,3,30,11,cr);c.r(3,8,28,10,cr);c.mirror() if not drip else None
    c.outline()
    c.r(5,5,26,5,h('F0B060'));c.px([(6,8),(12,9),(19,8),(25,9)],dk)
    for x,y in((8,11),(20,11),(14,22)): c.r(x+1,y,x+2,y+3,pe);c.r(x,y+1,x+3,y+2,pe);c.px([(x+1,y+1)],h('FF7A5C'))
    c.px([(18,20),(12,20),(16,12)],h('4FA83D'))
    if mode=='shock':
        for x in(11,17): c.r(x,13,x+3,16,W);c.r(x+1,14,x+2,15,K)
        c.r(14,18,17,20,K)
    elif mode=='happy': happy(c,11,14);happy(c,17,14);c.r(14,17,17,17,K);c.r(14,18,17,19,h('8E1230'))
    elif mode=='blink': c.r(12,15,13,15,K);c.r(18,15,19,15,K);c.r(14,18,17,18,K)
    else:
        for x in(12,18): c.r(x,13,x+1,16,K);c.px([(x,13)],W)
        c.px([(14,18),(17,18)],K);c.r(15,19,16,19,K)
    if bite:
        for bx,by,r in((29,4,5),(25,9,4),(30,10,4)):
            for y in range(32):
                for x in range(32):
                    q=math.hypot(x-bx,y-by)
                    if q<=r: c.px([(x,y)],(0,0,0,0))
        im=c.im.copy()
        for y in range(32):
            for x in range(32):
                p=im.getpixel((x,y))
                if p[3] and p!=K and any(0<=x+i<32 and 0<=y+j<32 and im.getpixel((x+i,y+j))[3]==0 for i,j in((1,0),(0,-1),(0,1),(-1,0))): c.px([(x,y)],K)
        if bite==2: c.px([(25,3),(27,6),(24,12),(28,12),(29,8)],cr)
    n=Image.new('RGBA',(32,32),(0,0,0,0));n.paste(c.im,(0,dy));return n
save('pizza',[(pizza(),400),(pizza('blink'),130),(pizza(),250),(pizza(drip=1),200),(pizza(drip=3),200),(pizza('happy',drip=3,dy=-1),200),(pizza('happy',drip=3),200),(pizza('happy',drip=3,dy=-1),200),(pizza('happy',drip=3),300),(pizza('shock',3,2,1),150),(pizza('shock',3,2,0),150),(pizza('shock',3,1,0),700),(pizza('blink',3,1),200),(pizza('happy',3,1),700)])

# astronaut: waves, then tumbles off through space
def astro(wave=0,rot=0,stars=0,mode='n',dy=0):
    w,s,v,o=h('F2F5FB'),h('B4BED2'),h('1E2F5C'),h('FF8A3D');c=C()
    c.r(7,17,24,25,s);c.r(10,17,21,26,w);c.r(10,26,14,29,w);c.r(17,26,21,29,w);c.r(10,28,14,29,o);c.r(17,28,21,29,o)
    c.r(5,18,8,24,w);c.r(5,23,8,24,o)
    if wave: x=26 if wave==1 else 28;c.r(23,18,27,20,w);c.r(x,12,x+2,19,w);c.r(x,11,x+2,12,o)
    else: c.r(23,18,26,24,w);c.r(23,23,26,24,o)
    c.e(6,2,25,18,w);c.outline()
    c.e(8,5,23,16,v);c.px([(10,8),(11,7),(12,7)],h('8FB8FF'));c.l([(20,14),(21,13)],h('4A6BB8'))
    f=h('FFE24D')
    if mode=='happy': happy(c,11,9,f);happy(c,17,9,f);c.r(14,13,17,13,f)
    elif mode=='o': c.r(12,8,13,10,f);c.r(18,8,19,10,f);c.r(15,12,16,13,f)
    else: c.r(12,8,13,10,f);c.r(18,8,19,10,f);c.px([(14,12),(17,12)],f);c.r(15,13,16,13,f)
    c.r(13,20,18,23,h('3D4E78'));c.px([(14,21)],h('FF3B3B'));c.px([(16,21)],h('6CFF5A'));c.px([(14,22),(15,22),(16,22),(17,22)],h('8FB8FF'))
    im=c.im
    if rot: im=im.rotate(rot)
    n=C()
    for i,(x,y) in enumerate(((2,4),(29,3),(1,27),(30,28),(3,14),(28,8))):
        n.px([(x,y)],h('FFF3A0'))
        if (i+stars)%3==0: n.px([(x-1,y),(x+1,y),(x,y-1),(x,y+1)],h('FFF3A0'))
    t=Image.new('RGBA',(32,32),(0,0,0,0));t.paste(im,(0,dy));n.im.alpha_composite(t);return n.im
save('astronaut',[(astro(0,0,0),300),(astro(0,0,1,dy=1),300)]+[(astro(1+i%2,0,i,'happy'),190) for i in range(6)]+[(astro(0,0,0,'o'),250)]+[(astro(0,-90*(i%4),i,'o'),170) for i in range(1,9)]+[(astro(0,0,1,'happy'),500)])
