import math,os,random
import draw
from draw import *
from draw import frog as frogim
def happy(c,x,y,col=K): c.px([(x,y+1),(x+1,y),(x+2,y),(x+3,y+1)],col)
def shift(im,dx,dy):
    n=Image.new('RGBA',(32,32),(0,0,0,0));n.paste(im,(dx,dy));return n
def over(*ims):
    n=Image.new('RGBA',(32,32),(0,0,0,0))
    for i in ims:n.alpha_composite(i)
    return n
def puff(k,cx=16,cy=17):
    c=C();a,b=h('F2F4FA'),h('BCC4D8')
    if k<2:
        r=6+4*k
        for i in range(6):
            q=i*math.pi/3+k*.4;x,y=cx+r*.8*math.cos(q),cy+r*.8*math.sin(q);c.e(round(x-5),round(y-5),round(x+5),round(y+5),b)
        c.e(cx-r,cy-r,cx+r-1,cy+r-1,a)
    else:
        for i in range(8):
            q=i*math.pi/4;x,y=round(cx+12*math.cos(q)),round(cy+12*math.sin(q));c.r(x-1,y-1,x+1,y+1,a);c.px([(x+1,y+1)],b)
    return c.im

# owl: slow blinks, then the head goes all the way round
def owl(l=1,r=1,rot=0,look=0,hoot=0):
    b,d,t,y=h('9A6B43'),h('6B4527'),h('E9CFA3'),h('FFC93B')
    c=C();c.e(6,12,25,29,b);c.r(6,17,8,25,d);c.r(23,17,25,25,d);c.e(10,17,21,28,t)
    for x,yy in((12,20),(16,20),(20,20),(14,22),(18,22),(12,24),(16,24),(20,24)): c.px([(x-1,yy),(x,yy+1)],d)
    c.r(10,28,13,29,y);c.r(18,28,21,29,y);c.outline()
    H=C();H.p([(5,1),(5,9),(12,5)],d);H.p([(26,1),(26,9),(19,5)],d);H.e(5,3,26,18,b);H.outline()
    for x,o in((7,l),(16,r)):
        H.e(x,6,x+8,14,t)
        if o: H.e(x+1,7,x+7,13,y);H.r(x+3+look,8,x+5+look,11,K);H.px([(x+3+look,8)],W)
        else: H.r(x+1,10,x+7,10,d)
    H.p([(14,12),(17,12),(16,16),(15,16)],h('FF8A3D'))
    if hoot:H.r(15,15,16,16,K)
    hd=H.im
    if rot:hd=hd.rotate(rot,center=(16,10.5))
    return over(c.im,hd)
save('owl',[(owl(),600),(owl(0,1),220),(owl(),200),(owl(1,0),220),(owl(),300),(owl(look=-1),350),(owl(look=1),350)]+[(owl(rot=a),130) for a in(-30,-60,-90,-135)]+[(owl(rot=180),350),(owl(0,0,rot=180),130),(owl(rot=180),400)]+[(owl(rot=a),110) for a in(135,90,45)]+[(owl(hoot=1),250),(owl(0,0),130),(owl(hoot=1),350)])

# turtle: plods along, hides, spins
def turtle(st=0,out=1,spin=None,blink=0):
    g,d,s,sd,sl=h('7CCB5A'),h('4B9438'),h('B5713A'),h('7A4521'),h('E0A766');c=C()
    if out:
        c.r(6+st,23,10+st,28,g);c.r(17-st,23,21-st,28,g);c.p([(4,22),(0,25),(5,25)],g)
        c.r(22,17,26,22,g);c.e(21,10,30,19,g)
    c.e(2,9,24,32,s);c.d.rectangle((0,24,24 if not out else 5,31),fill=(0,0,0,0))
    if out:c.d.rectangle((6,24,24,31),fill=(0,0,0,0));c.r(6+st,24,10+st,28,g);c.r(17-st,24,21-st,28,g)
    c.r(2,22,24,24,sl);c.outline()
    if spin is None: P=[(6,16),(12,12),(18,16),(12,18)]
    else: P=[((x+spin*3)%18+4,y) for x,y in((0,16),(6,13),(12,16),(6,19))]
    for x,y in P: c.r(x,y,x+3,y+2,sd);c.px([(x,y)],sl)
    if out:
        if blink:c.r(26,14,28,14,K)
        else:c.r(27,12,28,14,K);c.px([(27,12)],W)
        c.px([(27,17),(28,17),(29,16)],K);c.px([(25,16)],h('FF9DAA'))
    else: c.r(20,21,23,22,K)
    im=c.im
    return im if out else shift(im,3,4)
save('turtle',[(turtle(i%2),260) for i in range(5)]+[(turtle(0,blink=1),150),(turtle(),300),(turtle(out=0),350)]+[(shift(turtle(out=0,spin=i),(1,-1)[i%2],0),80) for i in range(12)]+[(turtle(out=0),450),(turtle(blink=1),200),(turtle(),400)])

# snowman: sun comes out, uh oh
def snow(m=0,mode='n',sun=0,fl=None):
    s=h('C3D6EE');c=C()
    # m = melt 0..4
    hy=5+[0,3,7,12,18][m]; by=15+[0,2,5,9,12][m]
    if m<4:
        c.e(5-m,by,26+m,31+m,W);c.e(9-m//2,hy,22+m//2,hy+12,W)
    else: c.e(1,26,30,33,W)
    c.d.rectangle((0,30,31,31),fill=(0,0,0,0))
    red=h('E23B3B')
    if m<4: c.r(10,hy+11,21,hy+12,red);c.r(19,hy+12,21,min(29,hy+16),red)
    c.outline(h('3C5A86'))
    hh=hy if m<4 else 22
    c.r(11,hh-5,20,hh+1,K);c.r(8,hh+1,23,hh+2,K);c.r(11,hh-1,20,hh,red)
    if m<4:
        e=hy+5
        if mode=='happy':happy(c,11,e-1);happy(c,17,e-1)
        elif mode=='o':
            c.r(12,e-1,13,e+1,K);c.r(18,e-1,19,e+1,K);c.r(15,e+5,16,e+5,K)
        else:c.r(12,e,13,e+1,K);c.r(18,e,19,e+1,K)
        c.r(15,e+2,19,e+3,h('FF8A1F'));c.px([(20,e+2)],h('FF8A1F'))
        if mode!='o':c.px([(13,e+4),(14,e+5),(15,e+5),(16,e+5),(17,e+4)],K)
    else: c.r(14,27,18,28,h('FF8A1F'));c.r(9,28,10,28,K);c.r(22,28,23,28,K)
    if m<2:c.px([(15,21+m*2),(16,21+m*2),(15,25+m),(16,25+m)],K)
    if 0<m<4:c.px([(7,20+m*2),(25,18+m*2),(10,14+m*3)],h('7FC4FF'))
    if sun:
        y=h('FFE12E');c.e(25+3-sun,-6+sun,35+3-sun,3+sun,y)
        if sun>=3:c.px([(22,2),(23,8),(29,10),(21,5)],y)
    if fl is not None:
        for i in range(9):c.px([((i*11+3)%32,(i*7+fl*3)%30)],h('E9F3FF'))
    return c.im
save('snowman',[(snow(fl=i,mode='happy' if i%4>1 else 'n'),200) for i in range(8)]+[(snow(0,'n',s),160) for s in(1,2,3)]+[(snow(0,'o',3),400),(snow(1,'o',3),260),(snow(2,'o',3),260),(snow(3,'o',3),260),(snow(4,sun=3),700)]+[(snow(4,fl=i),180) for i in range(3)]+[(snow(2,fl=3),120),(snow(1,fl=4),120)])

# donut: disco sprinkles, then a spin
def donut(ph=0,mode='n',rot=0,dy=0):
    b,bd,p,pl=h('E0A35A'),h('B87632'),h('FF7DB8'),h('FFB3D6');c=C()
    c.e(2,2,29,29,bd);c.e(2,1,29,27,b);c.e(4,2,27,24,p)
    for x,l in((6,2),(11,3),(17,2),(22,3)):c.r(x,19,x+3,22+l,p)
    c.outline();c.e(12,8,19,15,bd);c.e(12,9,19,15,(0,0,0,0));c.d.arc((11,7,20,16),0,360,fill=K)
    cs=[h(x) for x in('FFE93B','4AD9FF','FFFFFF','7CFF6B','8A5BFF')]
    for i,(x,y,v) in enumerate(((8,6,0),(14,4,1),(20,5,0),(24,10,1),(6,12,1),(9,9,1),(22,8,1),(24,16,1),(6,17,1),(17,4,0))):
        q=cs[(i+ph)%5];c.px([(x,y),(x,y+1)] if v else [(x,y),(x+1,y)],q)
    c.px([(7,8),(6,9)],pl)
    if mode=='happy':happy(c,8,17);happy(c,20,17);c.r(14,19,17,19,K);c.r(15,20,16,20,h('B3203A'))
    elif mode=='blink':c.r(9,18,11,18,K);c.r(20,18,22,18,K);c.px([(14,19),(15,20),(16,20),(17,19)],K)
    elif mode=='dizzy':
        for x in(8,20):c.px([(x,16),(x+2,16),(x+1,17),(x,18),(x+2,18)],K)
        c.r(14,20,17,20,K)
    else:
        for x in(9,20):c.r(x,16,x+1,18,K);c.px([(x,16)],W)
        c.px([(14,19),(15,20),(16,20),(17,19)],K)
    im=c.im.rotate(rot) if rot else c.im
    return shift(im,0,dy)
save('donut',[(donut(),450),(donut(0,'blink'),130),(donut(),300)]+[(donut(i,'happy',dy=i%2),170) for i in range(8)]+[(donut(0,'n',-90*i),110) for i in range(1,8)]+[(donut(0,'dizzy'),700)])

# mushroom: boing, boing, spores
def mush(sq=0,dy=0,mode='n',sp=None):
    r,dk,st,sh=h('E5383B'),h('A81E2A'),h('FFF0D6'),h('E3C9A0');c=C()
    t=4+sq*2;w=sq
    c.r(10-w,17+sq,21+w,28,st);c.e(9-w,24,22+w,29,st);c.r(20+w,18+sq,21+w,27,sh)
    cap=C();cap.e(3-w,t,28+w,t+22,r);cap.d.rectangle((0,18+sq,31,31),fill=(0,0,0,0));c.im.alpha_composite(cap.im)
    c.r(4-w,17+sq,27+w,17+sq,dk);c.outline()
    c.e(12,t+1,18,t+6,W);c.e(5,t+6,9,t+11,W);c.e(22,t+6,26,t+11,W);c.r(14,t+9,17,t+11,W)
    e=20+sq
    if mode=='happy':happy(c,11,e);happy(c,17,e);c.r(15,e+3,16,e+4,h('B3203A'))
    elif mode=='shut':c.r(11,e+1,13,e+1,K);c.r(18,e+1,20,e+1,K);c.r(15,e+3,16,e+3,K)
    else:
        for x in(12,18):c.r(x,e,x+1,e+2,K);c.px([(x,e)],W)
        c.px([(14,e+4),(17,e+4),(15,e+5),(16,e+5)],K)
    c.px([(10,e+3),(21,e+3)],h('FF9DAA'))
    n=C();
    if sp:
        for i in range(9):
            q=math.pi+i*math.pi/8;x,y=round(16+(11+sp*2)*math.cos(q)),round(13+(9+sp*2)*math.sin(q));n.px([(x,y),(x+1,y)] if i%2 else [(x,y)],h('FFE98A'))
    return over(shift(c.im,0,dy),n.im)
save('mushroom',[(mush(),450),(mush(mode='shut'),130),(mush(),300)]+[(mush(1,0,'shut'),110),(mush(0,-2,'happy'),110),(mush(0,-4,'happy'),130),(mush(0,-2,'happy'),110)]*3+[(mush(2,0,'shut'),350),(mush(0,-3,'happy',1),130),(mush(0,-2,'happy',2),150),(mush(0,0,'happy',3),180),(mush(0,0,'happy',4),180),(mush(0,0,'happy'),400)])

# wizard: the spell backfires
def hat(c,y=0,x=0):
    p,d,g=h('5B3FC4'),h('3D2791'),h('FFD93B')
    c.p([(17+x,0+y),(9+x,11+y),(23+x,11+y)],p);c.r(5+x,11+y,26+x,12+y,p);c.r(9+x,9+y,22+x,10+y,g)
    return [(15+x,6+y),(18+x,4+y),(17+x,8+y)]
def wiz(wand=0,sp=0,mode='n'):
    c=C();p,d,sk=h('5B3FC4'),h('3D2791'),h('F5C79A');br=h('E8ECF5')
    c.p([(9,19),(22,19),(27,30),(4,30)],p);c.r(10,12,21,18,sk)
    if wand:c.r(22,16,27,19,p);c.r(27,15,28,17,sk)
    else:c.r(22,21,26,24,p);c.r(26,22,27,24,sk)
    c.p([(9,17),(22,17),(18,28),(13,28)],br);stars=hat(c);c.outline()
    c.px(stars,h('FFE93B'))
    if mode=='o':c.r(12,14,13,16,K);c.r(18,14,19,16,K);c.r(15,19,16,20,K)
    elif mode=='happy':happy(c,11,14);happy(c,17,14)
    else:
        for x in(12,18):c.r(x,14,x+1,15,K)
        c.px([(11,13),(12,13),(19,13),(20,13)],br)
    c.r(15,16,16,17,h('E09A6A'));c.px([(12,18),(13,18),(18,18),(19,18)],W)
    c.l([(28,14),(29,8)] if wand else [(28,22),(30,17)],h('8A5A2B'));tx,ty=(29,6) if wand else (30,16)
    y=h('FFE93B');c.px([(tx,ty),(tx-1,ty),(tx+1,ty),(tx,ty-1),(tx,ty+1)],y)
    if sp:
        for i in range(6):
            q=i*math.pi/3+sp*.5;c.px([(round(tx-3+(3+sp)*math.cos(q)),round(ty+3+(3+sp)*math.sin(q)))],[y,h('4AD9FF'),h('FF7DB8')][i%3])
    return c.im
def wfrog(mode):
    f=frogim(mode=mode,look=1);c=C();s=hat(c,-3);c.outline();c.px(s,h('FFE93B'))
    return over(shift(f,0,2),shift(c.im,0,-2))
save('wizard',[(wiz(),500),(wiz(1),250),(wiz(0),200)]+[(wiz(1,i),130) for i in range(1,5)]+[(over(wiz(1,4,'o'),puff(0)),90),(puff(1),130),(over(wfrog('n'),puff(2)),130),(wfrog('n'),700),(wfrog('happy'),500),(puff(0),90),(puff(1),130),(over(wiz(0,0,'o'),puff(2)),130),(wiz(0,0,'o'),400),(wiz(0,0,'happy'),500)])

# chick: hatches
def egg(cr=0,rot=0):
    c=C();e=h('FFF3DC');c.e(6,3,25,29,e);c.e(6,9,25,30,e);c.outline()
    c.px([(11,8),(10,9),(10,10)],W)
    for x,y in((19,9),(12,22),(20,21),(14,13)):c.r(x,y,x+1,y+1,h('8FD3E8'))
    z=[(16,16),(15,17),(16,18),(17,17),(18,16),(19,17),(14,16),(13,17),(12,18),(11,17),(20,18),(21,17),(10,16),(9,17),(8,18),(22,16),(23,17),(24,18),(7,17)]
    if cr:c.px(z[:cr],K)
    return c.im.rotate(rot,center=(16,30)) if rot else c.im
def chick(up=0,mode='n',wing=0):
    y,o,e=h('FFDD3B'),h('FF8A1F'),h('FFF3DC');c=C();t=9-up
    c.r(15,t-3,16,t,y);c.px([(14,t-3),(17,t-4)],y);c.e(7,t,24,t+19,y)
    if wing:c.p([(7,t+9),(2,t+4),(3,t+11),(8,t+14)],y);c.p([(24,t+9),(29,t+4),(28,t+11),(23,t+14)],y)
    c.outline()
    if mode=='happy':happy(c,10,t+6);happy(c,18,t+6);c.p([(13,t+9),(18,t+9),(16,t+13),(15,t+13)],o);c.r(15,t+10,16,t+11,h('B3203A'))
    else:
        for x in(11,18):c.r(x,t+5,x+2,t+8,K) if mode=='n' else c.r(x,t+7,x+2,t+7,K);c.px([(x,t+5)],W if mode=='n' else y)
        c.r(14,t+9,17,t+10,o)
    c.px([(9,t+10),(22,t+10)],h('FF9D5C'))
    n=C();n.e(6,9,25,30,e)
    for x in range(32):
        top=20 if (x//2)%2 else 22
        for yy in range(0,top):n.im.putpixel((x,yy),(0,0,0,0))
    n.outline();
    for x,yy in((12,24),(20,25)):n.r(x,yy,x+1,yy+1,h('8FD3E8'))
    return over(c.im,n.im)
def notes(im,k):
    c=C()
    for x,y in((1,6-k),(27,3+k)):c.px([(x+1,y),(x+1,y+1),(x+1,y+2),(x+2,y),(x,y+3),(x+1,y+3)],h('7CE0FF'))
    return over(im,c.im)
save('chick',[(chick(2),500),(chick(2,'blink'),130),(chick(2),250)]+[(notes(chick(2+i%2,'happy',i%2),i%2),170) for i in range(8)]+[(chick(0,'blink'),160),(egg(),400)]+[(egg(0,r),100) for r in(6,0,-6,0,6,0,-6,0)]+[(egg(5),250),(egg(5,6),90),(egg(5,-6),90),(egg(12),250),(egg(12,6),90),(egg(12,-6),90),(egg(19),350),(chick(0,'blink'),130)])

# crab: scuttle and snap
def crab(dx=0,st=0,cl=0,cr=0,mode='n',up=0):
    r,d,l=h('F0533B'),h('B02E22'),h('FF9A7A');c=C();y=-0
    for i,x in enumerate((6,9,20,23)):
        k=(i+st)%2;c.l([(x+1,24),(x+(-2 if x<15 else 4),27+k),(x+(-2 if x<15 else 4),29+k-1)],d,2)
    for sx,o in((0,cl),(1,cr)):
        f=(lambda x:31-x) if sx else (lambda x:x)
        cy=10-up
        c.l([(f(7),20),(f(4),cy+5)],r,2)
        a,b=sorted((f(1),f(8)));c.e(a,cy-3,b,cy+4,r)
        if o:
            for q in range(4):
                for w in range(-(3-q)//2,(3-q)//2+1):c.px([(f(4)+w,cy-3+q)],(0,0,0,0))
    c.e(5,14,26,27,r);c.r(11,10,12,15,r);c.r(19,10,20,15,r);c.outline()
    for x in(10,18):
        if mode=='happy':c.r(x,8,x+3,11,r);c.px([(x,10),(x+1,9),(x+2,9),(x+3,10)],K)
        else:c.r(x,8,x+3,11,W);c.r(x+1+(dx>0)-(dx<0 and 0),9,x+2,11,K)
        c.d.rectangle((x-1,7,x+4,12),outline=K)
    c.px([(9,17),(10,16),(11,16)],l);c.px([(8,21),(23,21)],h('FFB3A0'))
    if mode=='happy':c.r(13,20,18,20,K);c.r(14,21,17,22,h('7A0F1E'))
    else:c.px([(13,20),(18,20)],K);c.r(14,21,17,21,K)
    return shift(c.im,dx,0)
save('crab',[(crab(),400)]+[(crab(x,i%2),110) for i,x in enumerate((1,2,1,0,-1,-2,-1,0)*2)]+[(crab(0,0,i%2,(i+1)%2,'happy',2),160) for i in range(8)]+[(crab(0,0,1,1),350)])

# ninja: throws a star, vanishes, reappears
def ninja(arm=0,mode='n',band=0):
    b,l,r,sk=h('2B2F45'),h('4A5072'),h('E5383B'),h('F5C79A');c=C()
    c.r(10,19,21,27,b);c.r(10,27,14,29,b);c.r(17,27,21,29,b)
    if arm:c.r(21,18,29,20,b);c.r(28,18,30,20,sk)
    else:c.r(22,19,24,25,b);c.r(22,24,24,25,sk)
    c.r(7,19,9,25,b);c.r(7,24,9,25,sk)
    c.e(6,2,25,19,b);c.p([(6,7),(1,5+band),(1,8+band),(6,9)],r);c.p([(6,8),(2,11-band),(4,13-band),(7,10)],r)
    c.outline(h('0A0B12'))
    c.r(6,6,25,8,r);c.r(8,10,23,14,sk);c.r(10,22,21,23,r)
    c.px([(10,4),(11,3),(12,3)],l)
    if mode=='happy':happy(c,10,11);happy(c,18,11)
    elif mode=='shut':c.r(10,12,13,12,K);c.r(18,12,21,12,K)
    else:
        for x in(11,18):c.r(x,11,x+2,13,W);c.r(x+1,11,x+2,13,K)
        c.l([(10,10),(13,11)],K);c.l([(21,10),(18,11)],K)
    # rim light so it reads on dark backgrounds
    im=c.im.copy()
    for y in range(32):
        for x in range(32):
            if im.getpixel((x,y))==h('0A0B12'):c.px([(x,y)],h('8089B8'))
    return c.im
def star(im,x,y,k):
    c=C();q=h('E6ECF8');P=[(0,0),(-2,0),(-1,0),(1,0),(2,0),(0,-2),(0,-1),(0,1),(0,2)] if k else [(0,0),(-1,-1),(-2,-2),(1,1),(2,2),(1,-1),(2,-2),(-1,1),(-2,2)]
    c.px([(x+a,y+b) for a,b in P],q);c.px([(x,y)],K);return over(im,c.im)
save('ninja',[(ninja(band=i%2),220) for i in range(4)]+[(ninja(mode='shut'),130),(ninja(),250),(star(ninja(1),28,14,0),90),(star(ninja(1),29,9,1),90),(star(ninja(1),30,4,0),90),(ninja(1),250),(ninja(mode='shut'),250),(over(ninja(mode='shut'),puff(0)),90),(puff(1),130),(puff(2),130),(C().im,450),(puff(0),90),(puff(1),130),(over(ninja(mode='happy'),puff(2)),130),(ninja(mode='happy',band=1),250),(ninja(mode='happy'),250),(ninja(mode='happy',band=1),250)])

# volcano: holds it in... can't
def volc(mode='n',lava=0,er=0,dx=0,red=0):
    b,d,l=h('8A5A44') if not red else h('B0543A'),h('5E3A2C'),h('B57F62');R,O,Y=h('FF3B1F'),h('FF9A1F'),h('FFE93B');c=C()
    c.p([(11,11),(20,11),(29,30),(2,30)],b);c.outline()
    c.p([(20,12),(28,29),(23,29),(18,12)],d);c.px([(8,20),(9,19),(6,25),(7,24)],l)
    c.r(11,11,20,12,R);c.r(12,11,19,11,O)
    for x,n in((11,lava),(15,lava//2),(19,lava+1 if lava else 0)):
        if n:c.r(x,12,x+1,12+n,R);c.px([(x,12+n-1)],O)
    if mode=='strain':
        for x in(10,18):c.px([(x,18),(x+1,19),(x+2,19),(x+1,20),(x,20)] if x==10 else [(x+2,18),(x+1,19),(x,19),(x+1,20),(x+2,20)],K)
        c.r(13,24,18,25,W);c.r(13,23,18,23,K);c.r(13,26,18,26,K);c.px([(15,24),(15,25)],K)
    elif mode=='yell':
        happy(c,9,18);happy(c,18,18);c.r(12,22,19,22,K);c.r(12,22,19,26,h('7A0F1E'));c.r(14,25,17,26,h('FF7A5C'))
    elif mode=='happy':happy(c,9,19);happy(c,18,19);c.px([(13,24),(14,25),(15,25),(16,25),(17,25),(18,24)],K)
    else:
        for x in(11,18):c.r(x,18,x+1,20,K);c.px([(x,18)],W)
        c.px([(14,23),(17,23),(15,24),(16,24)],K)
    c.px([(8,23),(23,23)],h('FF9D8A'))
    n=C()
    if er:
        k=er%2;n.r(13,3+k,18,11,R);n.r(14,2,17,11,O);n.r(15,4,16,11,Y);n.e(9,-3+k,22,5+k,R);n.e(11,-2+k,20,3+k,O)
        for x,y in(((5,3),(26,5),(3,9),(29,11),(8,8),(24,1)) if k else ((3,5),(28,3),(6,11),(26,9),(7,1),(23,7))):n.r(x,y,x+1,y+1,[R,O,Y][(x+y)%3])
    if er==-1:
        for x,y in((14,6),(17,3),(15,0)):n.d.ellipse((x,y,x+3,y+3),fill=h('B9BECC'))
    return shift(over(c.im,n.im),dx,0)
save('volcano',[(volc(),500),(volc(er=-1),350),(volc(),300)]+[(volc('strain',dx=(1,-1)[i%2],red=i>4),80) for i in range(10)]+[(volc('yell',i//2+1,1+i%2),110) for i in range(10)]+[(volc('happy',5,-1),350),(volc('happy',5),600)])
