import math,os
import draw, draw2, draw3
from draw import *
from draw3 import happy,shift,over,puff
T=(0,0,0,0)
def eyes(c,x1,x2,y,mode='n',col=K):
    if mode=='happy':happy(c,x1-1,y,col);happy(c,x2-1,y,col)
    elif mode=='shut':c.r(x1,y+1,x1+1,y+1,col);c.r(x2,y+1,x2+1,y+1,col)
    else:
        c.r(x1,y,x1+1,y+2,col);c.r(x2,y,x2+1,y+2,col)
        if col==K:c.px([(x1,y),(x2,y)],W)
def spark(c,x,y,col='FFE93B'):c.px([(x,y),(x-1,y),(x+1,y),(x,y-1),(x,y+1)],h(col))
FONT={'H':['X.X','X.X','XXX','X.X','X.X'],'E':['XXX','X..','XX.','X..','XXX'],'L':['X..','X..','X..','X..','XXX'],'O':['XXX','X.X','X.X','X.X','XXX']}

# ---------- replacements
def wave(rise,ph,duck=None,sun=0):
    a,b,l,d=h('1E7FE0'),h('4FB0F5'),h('BFE8FF'),h('1258AE');c=C();y=rise
    if y<16:
        c.e(-8,3+y,27,42+y,a)
        for i in range(3):                     # water lines climbing the face
            o=(ph+i*3)%9;c.d.arc((-8+o,5+o+y,27-o//2,44+y),200,320,fill=b if i%2 else d,width=1)
        c.e(13,9+y,33,28+y,T)
        c.p([(16,5+y),(25,8+y),(28,14+y),(25,13+y),(21,10+y),(15,10+y)],a)
        c.d.arc((12,8+y,33,28+y),130,275,fill=b,width=2)
        c.outline(h('0C3F80'))
        f=[(3,8),(6,5),(9,4),(12,3),(15,3),(18,4),(21,5),(24,7),(26,9),(28,12),(28,15)]
        for i,(x,yy) in enumerate(f):
            r=1+((i+ph)%3==0);c.r(x-r,yy+y-r,x+1,yy+y+1,W)
            if (i+ph)%2:c.px([(x,yy+y+2)],l)
        for i,(x,yy) in enumerate(((30,18),(27,18),(31,9),(29,6),(24,3))):
            if (i+ph)%2:c.px([(x,yy+y)],W)
    c.d.rectangle((0,26,31,31),fill=a)
    for x in range(32):
        k=(x+ph*2)%10;c.px([(x,25 if k<5 else 26)],W if k in(1,2,3) else l)
    for x in range(-ph%8-8,32,8):c.r(x,28,x+3,28,b);c.r(x+4,30,x+6,30,d)
    n=C()
    if sun:n.e(1,1,8,8,h('FFD93B')) if y>8 else None
    n.im.alpha_composite(c.im)
    if duck is not None:
        x,yy=duck;D=C();Y=h('FFD93B');D.r(x,yy+3,x+6,yy+5,Y);D.r(x-1,yy,x+2,yy+3,Y);D.px([(x+7,yy+2),(x+6,yy+2)],Y);D.outline();D.px([(x,yy+1)],K);D.r(x-2,yy+2,x-2,yy+2,h('FF8A1F'));n.im.alpha_composite(D.im)
    return n.im
rides=[(23,18),(21,19),(20,20),(19,20),(19,19),(20,20),(21,20),(22,19)]
save('water',[(wave(1,i,rides[i]),150) for i in range(8)]+[(wave(1,i,rides[i]),150) for i in range(4)]+[(wave(r,i,(20-i,20),1),130) for i,r in enumerate((4,8,12,16))]+[(wave(16,i,(16-i%2,20+i%2),1),190) for i in range(6)]+[(wave(r,i,(18+i,20),1),130) for i,r in enumerate((12,8,4))])

def laptop(mode='n',n=0,dx=0):
    m,d,li,s=h('C9D0DC'),h('8A93A6'),h('EEF1F7'),h('16233F');cy=h('5FF0E0');c=C()
    c.r(4,2,27,20,m);c.p([(4,22),(27,22),(31,28),(0,28)],m);c.r(0,28,31,29,d);c.r(5,20,26,22,d);c.outline()
    c.r(4,2,27,2,li);c.r(6,4,25,18,{'blue':h('2F6BFF'),'love':h('3A1540')}.get(mode,s))
    for y,o in((23,6),(25,4)):
        for x in range(o,32-o,3):c.r(x,y,x+1,y,s if (x+n)%4 or mode!='type' else cy)
    c.r(12,27,19,27,li)
    if mode=='type':
        for i,ch in enumerate('HELLO'[:n]):c.art(6+i*4,9,FONT[ch],{'X':cy})
        if n<5:c.r(6+n*4,13,8+n*4,13,W)
    elif mode=='love':c.r(10,7,13,9,h('FF2E93'));c.r(18,7,21,9,h('FF2E93'));c.p([(9,9),(22,9),(16,16),(15,16)],h('FF2E93'));c.r(11,8,12,8,W)
    elif mode=='blue':c.r(10,7,11,9,W);c.r(10,12,11,14,W);c.px([(19,6),(18,7),(17,8),(17,9),(17,10),(17,11),(17,12),(18,13),(18,14),(19,15)],W)
    elif mode=='load':c.d.rectangle((8,9,23,13),outline=W);c.r(10,11,10+n,11,cy)
    elif mode=='off':c.r(15,11,16,11,cy)
    else:
        eyes(c,10,20,7,mode,cy);
        if mode=='happy':c.r(13,12,18,12,cy);c.r(14,13,17,14,cy)
        else:c.px([(13,12),(18,12)],cy);c.r(14,13,17,13,cy)
    return shift(c.im,dx,0) if dx else c.im
L=laptop
save('computer',[(L(),500),(L('shut'),130),(L(),300)]+[(L('type',i),170) for i in range(6)]+[(L('type',5),500),(L('love'),250),(L('happy'),250),(L('love'),250),(L('happy'),350)]+[(L('blue',dx=(1,-1)[i%2]),80) for i in range(6)]+[(L('blue'),700),(L('off'),200)]+[(L('load',i),110) for i in(1,4,6,9,11)]+[(L('happy'),500)])

# ---------- deep space
def starpilot(ph=0,mode='n',boost=0,dy=0):
    r,rd,w,v=h('F2F4FA'),h('B9C2D6'),h('22B8A7'),h('24345F');c=C()
    c.p([(15,0),(16,0),(23,9),(23,23),(8,23),(8,9)],r);c.p([(15,0),(16,0),(20,5),(11,5)],w)
    c.p([(8,15),(8,24),(2,27),(3,20)],w);c.p([(23,15),(23,24),(29,27),(28,20)],w);c.r(12,23,19,25,rd);c.r(21,9,22,22,rd)
    c.outline();c.e(9,7,22,19,h('F2B632'));c.e(10,8,21,18,v)
    sk=h('E8A877');c.r(12,11,19,17,sk);c.r(11,9,20,11,h('7B3FA0'));c.r(11,12,11,15,h('7B3FA0'));eyes(c,13,17,12,mode)
    c.r(15,16,16,16,h('B3203A'));c.px([(12,9),(11,10)],W)
    n=C();
    for i,(x,y) in enumerate(((2,3),(28,6),(4,12),(29,15),(26,1))):
        yy=(y+ph*(5 if boost else 2))%26;n.r(x,yy,x,yy+(3 if boost else 0),h('FFF3A0'))
    f=ph%2;n.p([(12,25),(19,25),(16,31 if boost or f else 29),(15,31 if boost or f else 29)],h('FF7A1F'));n.p([(14,25),(17,25),(16,28+f),(15,28+f)],h('FFE93B'))
    if boost:n.p([(3,27),(6,26),(4,31)],h('FF7A1F'));n.p([(28,27),(25,26),(27,31)],h('FF7A1F'))
    n.im.alpha_composite(shift(c.im,0,dy));return n.im
save('starpilot',[(starpilot(i,dy=i%4//2),160) for i in range(8)]+[(starpilot(i,'shut'),130) for i in range(1)]+[(starpilot(i,'happy',1,(-1,0)[i%2]),80) for i in range(14)])

def lizard(col='43B86B',d='2A7D47',look=0,mode='n',ghost=0,tail=0):
    g,dk=h(col),h(d);b=h('E6D79A');c=C()
    if ghost:
        for x in(7,18):c.e(x,6,x+6,12,W);c.r(x+2+look,8,x+4+look,10,K)
        c.px([(11,20),(12,21),(13,21),(14,21),(15,21),(16,21),(17,21),(18,21),(19,20)],W);return c.im
    c.d.arc((20,17+tail,31,28+tail),180,480,fill=g,width=2)
    c.e(7,17,24,31,g);c.p([(16,0),(23,9),(9,9)],g);c.e(4,6,27,23,g);c.e(5,4,14,13,g);c.e(17,4,26,13,g)
    c.outline();c.r(12,24,19,30,b);c.r(8,23,23,24,h('7A4A2A'));c.r(14,23,17,25,h('FFC93B'))
    c.l([(9,24),(21,31)],h('7A4A2A'),2)
    for x,y in((6,16),(24,16),(9,19),(21,19),(15,4),(16,6)):c.r(x,y,x+1,y,dk)
    for x in(7,18):
        if mode=='shut':c.r(x,9,x+6,9,dk)
        else:c.e(x,6,x+6,12,W);c.r(x+2+look,8,x+4+look,10,K);c.px([(x+2+look,8)],W)
    c.px([(9,17),(10,18),(21,18),(22,17)],K);c.r(11,19,20,19,K);c.px([(14,14),(17,14)],dk)
    return c.im
Z=lizard;cols=[('43B86B','2A7D47'),('36B7C9','1F7685'),('7B6BE0','4C3FA0'),('E060A8','96316C'),('F0823C','A84E1A'),('F2C53C','AD8212')]
save('lizard',[(Z(),450),(Z(look=-1,tail=1),350),(Z(look=1),350),(Z(mode='shut'),150)]+[(Z(*q,tail=i%2),200) for i,q in enumerate(cols)]+[(Z(*q,tail=i%2),110) for i,q in enumerate(cols)]+[(Z(ghost=1),400),(Z(ghost=1,look=-1),350),(Z(ghost=1,look=1),350),(Z(),120),(Z(ghost=1),90),(Z(),500)])

def cargo(lift=0,mode='grump',n=1,roll=0):
    y,d,k=h('E8A33B'),h('A86A1A'),h('3B4152');c=C()
    c.r(3,11,19,25,y);c.r(5,3,17,11,y);c.r(3,23,19,25,d);c.r(20,4,21,27,k)
    c.outline();c.r(6,5,16,9,h('1B2233'))
    e=h('FF5B3B') if mode=='grump' else h('6CFF8A')
    if mode=='grump':c.l([(7,6),(9,7)],e);c.l([(15,6),(13,7)],e);c.r(8,8,9,8,e);c.r(13,8,14,8,e)
    elif mode=='happy':happy(c,7,6,e);happy(c,12,6,e)
    else:c.r(8,7,9,7,e);c.r(13,7,14,7,e)
    for x in range(4,19,4):c.p([(x,14),(x+1,14),(x-1+1,16),(x-1,16)],K)
    c.r(6,18,16,21,d);c.r(7,19,9,20,h('FFE08A'))
    for x in(3,13):c.e(x,24,x+7,31,K);c.r(x+2+roll,26,x+4+roll,28,h('9AA3B8'))
    L_=26-lift;c.r(20,L_,31,L_,k)
    for i in range(n):
        yy=L_-8-i*8;c.r(22,yy,30,yy+7,K);c.r(23,yy+1,29,yy+6,h('B57F4A'));c.r(26,yy+1,26,yy+6,h('7A4E28'))
    return c.im
save('cargobot',[(cargo(roll=i%2),260) for i in range(4)]+[(cargo(i*2,'n',roll=0),110) for i in range(1,8)]+[(cargo(14,'happy'),500)]+[(cargo(14-i*2,'n'),70) for i in range(1,8)]+[(cargo(0,'happy',2),350),(cargo(0,'grump',2),200),(cargo(0,'grump',2,1),200),(cargo(0,'n',0),300),(cargo(0,'grump',0),500)])

def nebula(ph=0,mode='n',glow=0):
    c=C();p=[h(x) for x in('5B2A9E','8E3FC4','D256C8','FF7FB0')]
    for i in range(4):                       # flowing hair
        o=round(1.4*math.sin(ph*math.pi/4+i));c.e(3+i+o,5+i*2,28-i+o,29-i*2,p[i])
        c.r(3+i+o,17,8+i+o,29-i,p[i]);c.r(23-i+o,17,28-i+o,29-i,p[i])
    c.e(9,9,22,23,h('3B4FC0'));c.p([(12,22),(19,22),(24,31),(7,31)],h('2A2F7A'))
    G=h('FFD93B');c.p([(9,9),(8,2),(12,6),(16,0),(19,6),(23,2),(22,9)],G);c.outline(h('1C1440'))
    c.r(9,8,22,9,h('E0A21E'));c.r(15,4,16,6,h('5FF0E0'))
    for i,(x,y) in enumerate(((5,14),(26,18),(7,24),(25,11),(6,20),(24,26))):
        c.px([(x,y)],W);
        if (i+ph)%3==0:spark(c,x,y,'FFFFFF')
    for x,y in((11,12),(20,20),(12,20)):c.px([(x,y)],h('AFC0FF'))
    eyes(c,12,18,14,mode,W if mode!='happy' else W);c.r(14,19,17,19,h('FF9DD0'));c.px([(11,17),(20,17)],h('FF7FB0'))
    if glow:
        for i in range(6):
            q=i*math.pi/3+glow*.35;x,y=round(15.5+14*math.cos(q)),round(16+13*math.sin(q));spark(c,x,y,'FFF3A0' if i%2 else '5FF0E0')
    return c.im
save('nebula',[(nebula(i),170) for i in range(8)]+[(nebula(0,'shut'),150)]+[(nebula(i,'happy',i+1),150) for i in range(10)])

def smug(op=0,look=0,mode='n',ph=0):
    k,d,l=h('4A3B6B'),h('2F2447'),h('6D5A99');c=C()
    c.p([(15,1),(16,1),(25,9),(25,18),(6,18),(6,9)],k);c.p([(8,15),(23,15),(29,31),(2,31)],k)
    if op:c.p([(4+0,17),(0,29),(8,31),(10,18)],k);c.p([(27,17),(31,29),(23,31),(21,18)],k)
    c.outline(h('130C24'));c.e(9,6,22,17,d);c.d.arc((8,5,23,18),180,360,fill=l)
    Y=h('FFE58A')
    if mode=='happy':happy(c,10,10,Y);happy(c,17,10,Y)
    elif mode=='shut':c.r(11,11,13,11,Y);c.r(18,11,20,11,Y)
    else:c.r(11+look,10,13+look,12,Y);c.r(18+look,10,20+look,12,Y);c.px([(12+look,11),(19+look,11)],K)
    if op:
        c.e(8,18,23,31,h('1A1230'));c.e(10,19,21,30,h('FFF1B8'));c.e(14,18,22,27,h('FFF9DC'));c.r(12,24,13,25,h('E0C67A'));c.r(17,26,18,27,h('E0C67A'));c.px([(16,22),(15,28)],h('E0C67A'))
        if op>1:
            for i,(x,y) in enumerate(((6,19),(25,19),(5,26),(26,26),(9,16),(22,16))):
                if (i+ph)%2:spark(c,x,y,'FFF3A0')
    else:c.l([(16,18),(16,30)],d);c.r(14,18,17,19,h('E0A21E'));c.px([(8,24),(23,24)],l)
    return c.im
save('smuggler',[(smug(),400),(smug(look=-1),350),(smug(look=1),350),(smug(look=-1),250),(smug(),200),(smug(1),120)]+[(smug(2,0,'happy',i),190) for i in range(8)]+[(smug(1,look=1),130),(smug(look=1),350),(smug(mode='shut'),250)])

# ---------- high fantasy
def archer(draw_=0,arrow=None,mode='n',hit=0):
    g,d,sk,hr=h('5A56B8'),h('393580'),h('C98F68'),h('8E2F4A');c=C()
    c.p([(7,20),(20,20),(23,31),(4,31)],g);c.e(4,3,22,20,hr);c.r(4,12,7,24,hr);c.p([(4,11),(0,7),(5,15)],sk);c.p([(22,11),(26,7),(21,15)],sk)
    c.e(6,6,20,19,sk);c.p([(5,10),(6,5),(20,5),(21,10),(14,7)],hr);c.r(19,21,25,23,sk)
    c.outline();c.r(6,8,20,8,h('E8EDF7'));c.r(12,7,14,9,h('5FF0E0'));eyes(c,9,16,11,mode);c.px([(12,16),(13,16),(14,16)] if mode!='o' else [(13,16),(13,17)],h('B3203A'));c.r(5,24,21,25,h('7A4A2A'));c.r(12,24,14,25,h('FFC93B'));c.px([(8,15),(18,15)],h('FF9D9D'))
    c.d.arc((20,12,29,31),-90,90,fill=h('8A5A2B'),width=2)
    s=h('EDEFF5');bx=25-draw_*3;c.l([(25,12),(bx,21)],s);c.l([(bx,21),(25,31)],s)
    def ar(x):
        c.l([(x-6,21),(x+3,21)],h('C79A5B'));c.px([(x+4,21),(x+3,20),(x+3,22)],h('FF2E93'));c.px([(x+4,20),(x+4,22),(x+5,21)],h('FF2E93'));c.px([(x-6,20),(x-6,22)],W)
    if arrow is not None:ar(arrow)
    if hit:
        for i,(x,y) in enumerate(((26,4),(22,1),(28,9))):
            if i<hit:c.art(x,y,HEART,{'X':h('FF2E93')})
    return c.im
save('archer',[(archer(arrow=26),500),(archer(arrow=26,mode='shut'),130),(archer(arrow=26),250),(archer(1,23),200),(archer(2,20),200),(archer(2,20,'shut'),450),(archer(0,28,'o'),60),(archer(0,33,'o'),60),(archer(0),350),(archer(0,None,'happy',1),200),(archer(0,None,'happy',2),200),(archer(0,None,'happy',3),600)])

def smith(p=0,mode='n',ph=0):
    sk,b,bd,a,m=h('E9B48A'),h('D9572B'),h('A33A18'),h('6B4A35'),h('9AA3B8');c=C()
    c.r(4,16,20,28,h('4A6FA5'));c.r(5,28,10,30,K);c.r(14,28,19,30,K);c.e(5,4,19,17,sk);c.e(4,1,20,10,m)
    c.p([(4,13),(20,13),(18,26),(12,30),(6,26)],b);c.r(1,17,4,23,sk)
    if p==0:c.l([(20,18),(24,8)],sk,3);c.l([(24,8),(26,2)],h('8A5A2B'),2);c.r(22,0,30,4,m)
    elif p==1:c.l([(20,18),(24,14)],sk,3);c.l([(24,14),(28,10)],h('8A5A2B'),2);c.r(26,7,31,12,m)
    else:c.l([(20,18),(23,19)],sk,3);c.l([(23,18),(28,17)],h('8A5A2B'),2);c.r(26,15,31,20,m)
    c.p([(20,22),(31,22),(29,25),(28,30),(31,31),(20,31),(23,30),(23,25)],h('4B5468'))
    c.outline();c.r(5,8,19,9,h('6E7890'));c.px([(8,4),(9,3)],W);c.r(22,21,29,22,h('FF8A1F') if p==2 else h('FF5A2B'))
    eyes(c,8,15,11,mode);c.r(11,13,13,14,h('D98E64'));c.r(9,17,15,17,bd) if mode!='happy' else c.r(10,17,14,18,h('7A0F1E'))
    for x in(7,11,15):c.r(x,20,x,25,bd)
    c.r(10,26,14,27,h('FFC93B'))
    if p==2:
        for i,(x,y) in enumerate(((21,18),(24,12),(30,12),(20,14),(27,11),(31,14))):c.r(x,y-ph%2*2,x+(i%2),y-ph%2*2,h('FFE93B') if i%2 else h('FF8A1F'))
    return c.im
hit=lambda i:[(smith(0),260),(smith(1),70),(smith(2,'shut',i),90),(smith(2,'n',i+1),130),(smith(1),110)]
save('blacksmith',[(smith(),350)]+hit(0)+hit(1)+hit(0)+[(smith(0,'happy'),700)])

def tree(s=0,mode='n',fall=None,sway=0,bird=0):
    b,d=h('8A5F3C'),h('5E3E25');pal=[('4FB64A','2E8433','8CE07A'),('F2A93B','C9701E','FFD56B'),('F7FAFF','C3D3EA','FFFFFF'),('FF9CC8','E0669E','FFD0E6')][s];c=C();l,ld,ll=map(h,pal)
    c.p([(9,14),(22,14),(23,27),(28,31),(3,31),(8,27)],b);c.l([(9,19),(3,15)],b,3);c.l([(22,19),(28,15)],b,3)
    o=sway
    for x0,y0,x1,y1 in((1,5,14,16),(17,5,30,16),(6,0,25,13)):c.e(x0+o,y0,x1+o,y1,l)
    c.outline();c.r(8+o,12,23+o,13,ld);c.r(4+o,13,9+o,13,ld);c.r(22+o,13,27+o,13,ld);c.r(10+o,3,14+o,4,ll);c.r(4+o,8,6+o,8,ll);c.r(20+o,7,22+o,7,ll)
    eyes(c,11,19,17,mode);c.r(10,15,13,15,d);c.r(18,15,21,15,d);c.r(15,18,16,21,d)
    if mode=='happy':c.r(12,23,19,23,K);c.r(13,24,18,25,h('5A1F14'))
    else:c.r(13,24,18,24,K)
    c.px([(9,26),(10,28),(21,27),(20,29)],d)
    if fall is not None:
        for i in range(7):c.px([((i*9+2+fall%3)%32,14+(i*5+fall*3)%17)],l if s else ll)
    if bird:
        B=h('4AA8FF');c.r(25,2-0,29,5,K);c.r(26,2,28,4,B);c.px([(28,2)],K);c.px([(30,3)],h('FFB020'))
    return c.im
save('treant',[(tree(0,sway=i%2),350) for i in range(3)]+[(tree(0,'shut'),130),(tree(0,'happy'),600)]+[(tree(1,'n',i,i%2),190) for i in range(6)]+[(tree(2,'shut' if i<3 else 'n',i),220) for i in range(5)]+[(tree(3,'happy',i,i%2),200) for i in range(5)])

def dragon(mode='n',w=0,fire=0,dy=0,puffs=0):
    p,d,b,o=h('D9483B'),h('96261F'),h('FFD9A0'),h('FFB02E');c=C()
    c.p([(8,17),(0,8 if w else 21),(2,20 if w else 27),(9,24)],o);c.p([(23,17),(31,8 if w else 21),(29,20 if w else 27),(22,24)],o)
    c.e(7,14,24,30,p);c.p([(8,7),(5,0),(12,4)],b);c.p([(23,7),(26,0),(19,4)],b);c.e(5,3,26,19,p);c.e(8,11,23,20,p)
    c.r(8,29,12,30,d);c.r(19,29,23,30,d);c.outline();c.e(11,20,20,29,b);c.r(12,23,19,23,o);c.r(12,26,19,26,o)
    for y in(4,7):c.r(15,y,16,y+1,d)
    c.px([(13,13),(18,13)],K)
    if mode=='sniff':
        for x in(9,19):c.r(x,9,x+3,9,K)
        c.r(14,16,17,17,K)
    elif mode=='sneeze':
        c.px([(9,8),(10,9),(11,10),(10,10),(9,11),(22,8),(21,9),(20,10),(21,10),(22,11)],K);c.r(12,15,19,18,h('7A0F1E'))
    else:
        eyes(c,9,20,8,mode);
        if mode=='happy':c.r(13,16,18,16,K);c.r(14,17,17,18,h('FF7A9A'))
        else:c.px([(12,16),(19,16)],K);c.r(13,17,18,17,K);c.px([(14,18),(17,18)],W)
    n=C();n.im.alpha_composite(shift(c.im,0,dy))
    if fire:
        f=fire%2;n.p([(14,16),(17,16),(24+f,31),(7-f,31)],h('FF3B1F'));n.p([(14,17),(17,17),(21,31),(10,31)],h('FF9A1F'));n.p([(15,18),(16,18),(18+f,31),(13-f,31)],h('FFE93B'))
    if puffs:
        for x in(1,28):n.d.ellipse((x,16-puffs*3,x+2,18-puffs*3),outline=h('C9CEDA'))
    return n.im
D_=dragon
save('dragon',[(D_('n',i%2,dy=-(i%2)),220) for i in range(6)]+[(D_('sniff',dy=-1),250),(D_('n'),120),(D_('sniff',dy=-2),350)]+[(D_('sneeze',1,2+i%2),90) for i in range(8)]+[(D_('shut',0,0,0,i),150) for i in(1,2,3)]+[(D_('happy',i%2,dy=-(i%2)),200) for i in range(4)])

def king(cur=0,mode='n',ph=0):
    r,rd,G,GD=h('A8283E'),h('701528'),h('FFD23B'),h('C98E14');sk=h('EDBE95') if not cur else h('DDE8E2');c=C()
    c.p([(8,20),(23,20),(29,31),(2,31)],r if not cur else h('3A4A5E'));c.e(7,7,24,23,sk)
    if not cur:c.p([(7,16),(24,16),(20,27),(11,27)],h('9A6A3A'))
    else:c.r(11,20,20,25,sk)
    c.p([(6,9),(5,1),(10,5),(15,0),(16,0),(21,5),(26,1),(25,9)],G);c.outline();c.r(7,8,24,9,GD);c.r(15,3,16,5,h('FF3B5C') if not cur else h('3DF29A'))
    c.px([(9,6),(22,6)],h('4AA8FF') if not cur else h('3DF29A'))
    if cur:
        g=h('3DF29A')
        for x in(9,18):c.r(x,12,x+4,16,K);c.r(x+1+ph%2,13,x+2+ph%2,14,g)
        c.px([(15,17),(16,17),(15,18),(16,18)],K);c.r(11,21,20,21,K)
        for x in(12,14,17,19):c.r(x,20,x,24,K)
        for i in range(5):c.px([((3+i*7+ph)%32,(28-i*5-ph*2)%30)],g)
        c.r(7,27,24,27,h('8FA0B0'))
    else:
        eyes(c,11,19,12,mode);c.r(10,10,13,10,h('6B4522'));c.r(18,10,21,10,h('6B4522'));c.r(15,14,16,16,h('D9A075'))
        if mode=='o':c.r(14,19,17,21,K)
        elif mode=='happy':c.r(13,19,18,19,K);c.r(14,20,17,20,h('B3203A'))
        else:c.r(13,19,18,19,h('5E3A18'))
        c.r(5,28,26,29,W);c.px([(8,28),(13,29),(18,28),(23,29)],K)
    return c.im
save('king',[(king(),600),(king(0,'shut'),130),(king(),300),(king(0,'o'),250)]+[(king(i%2,'o',i),70) for i in range(1,6)]+[(king(1,ph=i),190) for i in range(9)]+[(king(i%2,'o',i),70) for i in range(6)]+[(king(0,'o'),350),(king(0,'happy'),700)])

# ---------- funny pages
def fox(gl=None,look=0,mode='n'):
    o,w,k,t=h('F07A2E'),h('FFF3E3'),h('4A2A1A'),h('B98A55');c=C()
    c.p([(6,22),(25,22),(29,31),(2,31)],t);c.p([(3,2),(3,14),(12,10)],o);c.p([(28,2),(28,14),(19,10)],o)
    c.p([(3,10),(28,10),(27,18),(17,25),(14,25),(4,18)],o);c.p([(4,17),(12,17),(15,24),(14,25)],w);c.p([(27,17),(19,17),(16,24),(17,25)],w)
    H=h('6B4A2F');c.r(9,2,22,8,H);c.r(4,8,27,9,H);c.outline();c.r(9,6,22,7,h('2B1B10'));c.r(11,3,13,3,h('8E6643'))
    eyes(c,9+look,21+look,13,mode);c.r(14,22,17,24,K);c.px([(14,22)],W);c.r(8,11,11,11,k);c.r(20,11,23,11,k)
    c.p([(11,26),(20,26),(16,31)],h('8E6643'));c.r(15,27,16,30,h('E23B3B'))
    if gl is not None:
        x,y=gl;c.l([(x+7,y+7),(x+11,y+12)],K,3);c.l([(x+7,y+7),(x+10,y+11)],h('C98E14'),1);c.e(x-1,y-1,x+9,y+9,K);c.e(x,y,x+8,y+8,h('FFC93B'));c.e(x+1,y+1,x+7,y+7,h('D8F3FF'))
        if 14<x<20:c.r(x+2,y+2,x+6,y+6,W);c.r(x+3+look,y+3,x+5+look,y+6,K);c.px([(x+3+look,y+3)],W)
        else:c.px([(x+2,y+3),(x+3,y+2)],W)
    return c.im
save('detective',[(fox(),450),(fox(mode='shut'),130),(fox(look=-1),350),(fox(look=1),350)]+[(fox((22-i,25-i*3)),110) for i in range(4)]+[(fox((18,10),look=l),350) for l in(0,-1,1,0)]+[(fox((18,10),mode='happy'),500),(fox((21,20)),120),(fox(mode='happy'),500)])

def dj(b=0,mode='n',ph=0,arm=0):
    g,d,pk,k=h('9C9FB5'),h('6C6F88'),h('FFB0C4'),h('23263A');n3=['FF2E93','4AD9FF','FFE93B','6CFF8A'];c=C();y=b
    c.e(1,1+y,12,12+y,g);c.e(19,1+y,30,12+y,g);c.e(3,3+y,10,10+y,pk);c.e(21,3+y,28,10+y,pk)
    c.e(6,5+y,25,22+y,g);c.r(9,19+y,22,26,h('7B3FF0'))
    if arm:c.l([(23,22),(28,13)],g,3)
    c.outline();c.d.arc((5,3+y,26,24+y),190,350,fill=k,width=2);C2=h(n3[ph%4]);c.r(3,11+y,6,17+y,k);c.r(25,11+y,28,17+y,k);c.r(4,12+y,5,16+y,C2);c.r(26,12+y,27,16+y,C2)
    if mode=='shades':c.r(9,11+y,14,14+y,K);c.r(17,11+y,22,14+y,K);c.r(9,11+y,22,11+y,K);c.px([(10,12+y),(18,12+y)],W)
    else:eyes(c,11,19,11+y,mode)
    c.r(15,16+y,16,16+y,h('FF6F91'));c.px([(13,18+y),(14,19+y),(15,18+y),(16,18+y),(17,19+y),(18,18+y)],K)
    c.r(1,24,30,31,K);c.r(2,25,29,30,h('3A3F5C'))
    for x in(4,19):
        c.e(x,24,x+8,31,K);c.r(x+3,27,x+5,28,C2);q=[(1,0),(3,2),(1,3),(-1,1)][ph%4];c.px([(x+3+q[0]*1,26+q[1])],W)
    for i in range(3):
        v=(ph*(i+2)+i)%4;c.r(14+i*2,29-v,14+i*2,29,h(n3[i]))
    return c.im
save('dj',[(dj(i%2,'n',i//2),190) for i in range(8)]+[(dj(0,'shut'),130)]+[(dj(i%2,'shades',i,i%4<2),150) for i in range(16)])

def kite(k=0,mode='n',lift=0,ph=0):
    b,d,t=h('A86E3F'),h('7A4A26'),h('EBC79A');c=C();y=-lift
    c.e(3,13+y,8,18+y,b);c.e(14,13+y,19,18+y,b);c.e(3,14+y,19,27+y,b);c.r(6,25+y,16,29+y,h('E23B3B'));c.r(5,29+y,9,30+y,b);c.r(13,29+y,17,30+y,b);c.l([(16,26+y),(21,20+y)],b,2)
    c.outline();c.e(7,20+y,15,26+y,t);eyes(c,7,14,18+y,mode);c.r(10,21+y,12,22+y,K)
    if mode=='o':c.r(10,24+y,12,25+y,K)
    elif mode=='happy':c.r(9,24+y,13,24+y,K);c.r(10,25+y,12,25+y,h('FF6F91'))
    else:c.px([(9,24+y),(10,25+y),(11,24+y),(12,25+y),(13,24+y)],K)
    kx,ky=[(22,3),(23,2),(21,2),(22,1)][k%4];ky=max(ky-lift//3,0)
    c.l([(21,20+y),(kx+3,ky+9)],W)
    q=C();q.p([(kx+3,ky),(kx+7,ky+4),(kx+3,ky+10),(kx-1,ky+4)],h('4AA8FF'));q.p([(kx+3,ky),(kx+7,ky+4),(kx+3,ky+4)],h('FFD93B'));q.p([(kx+3,ky+4),(kx+3,ky+10),(kx-1,ky+4)],h('FF5B7F'));q.outline();c.im.alpha_composite(q.im)
    for i in range(3):c.px([(kx+4+((i+ph)%2)*2,ky+12+i*2),(kx+5+((i+ph)%2),ky+12+i*2)],h('FF8A1F'))
    if lift:c.r(2,31,18,31,h('3FA535'))
    else:c.r(0,31,31,31,h('3FA535'))
    if lift or ph%4==1:
        for x,yy in((1,6),(8,3),(3,10)):c.r((x+ph*3)%16,yy,(x+ph*3)%16+3,yy,h('D8ECFF'))
    return c.im
save('kite',[(kite(i,'n',0,i),220) for i in range(6)]+[(kite(0,'happy',0,i),200) for i in range(3)]+[(kite(i,'o',l,i),130) for i,l in enumerate((2,4,6,8,10))]+[(kite(i,'happy',10-(i%2),i),180) for i in range(8)]+[(kite(i,'happy',l,i),130) for i,l in enumerate((7,4,2,0))])

def lemon(mode='n',cup=0,coin=None,fill=0):
    o,w,Y=h('E8A65A'),h('FFF3E0'),h('FFE03B');c=C()
    c.e(7,7,11,11,o);c.e(20,7,24,11,o);c.e(7,8,24,25,o);c.r(2,20,29,31,h('C98A4B'));c.r(3,0,4,22,h('9A6533'));c.r(27,0,28,22,h('9A6533'))
    c.r(1,0,30,5,W);[c.r(x,0,x+2,5,Y) for x in range(1,30,6)];c.outline()
    c.e(10,14,21,21,w);c.r(8,7,23,8,h('3BA55B'));c.r(12,6,19,7,h('3BA55B'));eyes(c,11,19,11,mode);c.r(15,14,16,15,h('FF7A9A'))
    c.r(14,17,17,17,K) if mode!='happy' else (c.r(13,17,18,17,K),c.r(14,18,17,18,h('B3203A')))
    c.px([(9,15),(22,15)],h('FF9D7A'))
    c.r(1,20,30,21,h('EFC07E'));c.r(7,24,24,29,W);
    c.e(9,24,14,29,Y);c.px([(10,25)],W);c.r(17,25,18,28,h('3BA55B'));c.r(20,25,21,28,h('3BA55B'));c.r(16,26,22,26,h('3BA55B'))
    c.r(23,14,27,19,K);c.r(24,15,26,18,h('CFEFFF'));c.r(24,17-(1 if not cup else 0),26,18,Y)
    if cup:
        c.r(4,15,9,19,K);c.r(5,15,8,18,h('E6F7FF'))
        if fill:c.r(5,19-fill,8,18,Y)
        if fill>=3:c.l([(7,15),(9,11)],h('FF5B7F'))
    if coin is not None:x,y=coin;c.e(x,y,x+4,y+4,K);c.r(x+1,y+1,x+3,y+3,h('FFC93B'));c.px([(x+2,y+2)],W)
    return c.im
save('lemonade',[(lemon(),500),(lemon('shut'),130),(lemon(),250)]+[(lemon('n',0,(5,y)),100) for y in(6,9,12,15)]+[(lemon('happy',0,(5,15)),300)]+[(lemon('n',1,None,f),200) for f in(0,1,2,3)]+[(lemon('happy',1,None,3),900),(lemon('happy'),300)])

def coon(b=0,mode='n',scope=0,ph=0):
    g,d,w,bx,bd=h('9DA3AF'),h('3C404E'),h('EEF0F4'),h('C9935A'),h('9A6A3A');c=C();y=b
    c.e(6,6+y,11,12+y,d);c.e(20,6+y,25,12+y,d);c.e(6,7+y,25,22+y,g)
    c.e(6,1+y,25,9+y,W);c.r(8,7+y,23,9+y,h('27407F'));c.r(8,10+y,23,10+y,K)
    c.p([(2,20+y),(29,20+y),(26,29+y),(5,29+y)],bx);c.outline()
    c.r(7,12+y,24,15+y,d);c.e(12,14+y,19,20+y,w);c.r(15,15+y,16,16+y,K);c.px([(8,17+y),(23,17+y)],w);c.px([(14,18+y),(17,18+y)],K);c.r(15,18+y,16,18+y,K)
    if mode=='happy':happy(c,9,12+y,W);happy(c,19,12+y,W)
    elif mode=='shut':c.r(9,13+y,12,13+y,W);c.r(19,13+y,22,13+y,W)
    else:
        for x in(10,19):c.r(x,12+y,x+2,14+y,W);c.r(x+1,13+y,x+1+(x>15),14+y,K)
    c.r(2,20+y,29,21+y,h('E0B27A'));c.r(5,26+y,26,26+y,bd);c.r(8,7+y,23,9+y,h('27407F'));c.r(14,5+y,17,8+y,h('FFC93B'));c.px([(14,5+y),(17,5+y)],W);c.r(8,10+y,23,11+y,K)
    c.r(9,23+y,11,25+y,h('E23B3B'));c.r(12,23+y,14,23+y,bd);c.r(18,23+y,22,24+y,bd)
    if scope:c.r(21,12+y,25,15+y,K);c.r(22,13+y,24,14+y,h('C98E14'));c.r(25,11+y,30,16+y,K);c.r(26,12+y,29,15+y,h('FFC93B'));c.px([(30,12+y),(30,13+y)],h('BFE8FF'))
    for x in range(32):
        k=(x+ph*2)%8;c.r(x,28 if k<4 else 29,x,31,h('2F8FE8'));c.px([(x,28 if k<4 else 29)],h('CDEBFF'))
    return c.im
save('captain',[(coon(i%4//2,'n',0,i),180) for i in range(8)]+[(coon(1,'shut',0,0),140)]+[(coon(i%4//2,'n',1,i),200) for i in range(8)]+[(coon(-(i%2),'happy',0,i),160) for i in range(8)])
