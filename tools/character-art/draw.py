import os
from PIL import Image, ImageDraw
# Finished GIFs go straight into the app. Set CHARACTER_OUT to build somewhere else.
OUT=os.environ.get('CHARACTER_OUT') or os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../frontend/public/characters')
os.makedirs(OUT,exist_ok=True)
K=(0,0,0,255);W=(255,255,255,255)
def h(s): return tuple(int(s[i:i+2],16) for i in (0,2,4))+(255,)
class C:
    def __init__(s): s.im=Image.new('RGBA',(32,32),(0,0,0,0)); s.d=ImageDraw.Draw(s.im)
    def e(s,x0,y0,x1,y1,c): s.d.ellipse((x0,y0,x1,y1),fill=c)
    def r(s,x0,y0,x1,y1,c): s.d.rectangle((x0,y0,x1,y1),fill=c)
    def p(s,pts,c): s.d.polygon(pts,fill=c)
    def l(s,pts,c,w=1): s.d.line(pts,fill=c,width=w)
    def px(s,pts,c):
        for x,y in pts:
            if 0<=x<32 and 0<=y<32: s.im.putpixel((x,y),c)
    def art(s,x,y,rows,m):
        for j,row in enumerate(rows):
            for i,ch in enumerate(row):
                if ch in m: s.px([(x+i,y+j)],m[ch])
    def outline(s,c=K):
        a=s.im.copy()
        for y in range(32):
            for x in range(32):
                if a.getpixel((x,y))[3]==0 and any(0<=x+i<32 and 0<=y+j<32 and a.getpixel((x+i,y+j))[3] for i,j in((1,0),(-1,0),(0,1),(0,-1))): s.im.putpixel((x,y),c)
    def mirror(s):
        for y in range(32):
            for x in range(16): s.im.putpixel((31-x,y),s.im.getpixel((x,y)))
HEART=['X.X','XXX','.X.']
BIGHEART=['XX.XX','XXXXX','XXXXX','.XXX.','..X..']
def save(name,frames):
    cols=[]
    for im,_ in frames:
        for _,c in im.getcolors(1024):
            if c[3] and c not in cols: cols.append(c)
    pal=[255,0,255]+[v for c in cols for v in c[:3]]
    out=[]
    for im,_ in frames:
        p=Image.new('P',(32,32),0);p.putpalette(pal+[0]*(768-len(pal)))
        p.putdata([cols.index(c)+1 if c[3] else 0 for c in im.getdata()])
        out.append(p.resize((224,224),Image.NEAREST))
    out[0].save(f'{OUT}/{name}.gif',save_all=True,append_images=out[1:],duration=[d for _,d in frames],loop=0,disposal=2,transparency=0,optimize=False)

# cat: tracks a laser dot, then goes wide-eyed
def cat(dot,look,mode='n'):
    o,dk,cr,pk=h('F59331'),h('C9641A'),h('FFE9CC'),h('FF7FA5')
    c=C()
    c.p([(4,3),(4,14),(13,8)],o); c.e(3,7,28,27,o)
    c.px([(6,7),(6,8),(7,8),(6,9),(7,9),(8,9)],pk)
    c.r(15,7,15,11,dk); c.r(12,8,12,10,dk)
    c.r(4,17,6,17,dk); c.r(4,20,6,20,dk)
    c.e(10,18,21,26,cr); c.mirror(); c.outline()
    for s in(0,1):
        x=8 if not s else 19
        if mode=='blink': c.r(x,15,x+4,15,K)
        else:
            c.r(x,12,x+4,17,h('D8F05A'));c.px([(x,12),(x+4,12),(x,17),(x+4,17)],o)
            if mode=='wide': c.r(x+1,12,x+3,17,K);c.px([(x+1,13)],W)
            else: c.r(x+1+look,12,x+2+look,17,K)
    c.r(15,19,16,19,pk);c.r(14,18,17,18,pk)
    if mode=='wide': c.r(14,22,17,24,h('B3203A'));c.r(14,21,17,21,K)
    else: c.px([(15,20),(16,20),(15,21),(16,21),(14,22),(13,22),(12,21),(17,22),(18,22),(19,21)],K)
    if dot: x,y=dot;c.r(x,y,x+1,y+1,h('FF0000'))
    return c.im
save('cat',[(cat(None,0),600),(cat(None,0,'blink'),130),(cat(None,0),300),(cat((1,29),-1),220),(cat((6,28),-1),180),(cat((11,30),0),180),(cat((17,28),1),180),(cat((23,30),2),180),(cat((28,28),2),350),(cat((15,29),0,'wide'),800)])

# frog: snags a fly
def frog(fly=None,tongue=None,mode='n',look=0,wing=0,puff=0):
    g,dk,be=h('4CC23C'),h('2C8A2A'),h('CDF08A')
    c=C()
    c.e(1,21,11,29,dk);c.e(5,14,26,29,g);c.e(3,9,28,22,g);c.e(5,4,13,13,g)
    c.e(9,20,22,29,be);c.r(4,28,10,29,g);c.r(9,24,10,28,dk)
    if puff:c.e(8,18,23,28,be)
    c.mirror();c.outline()
    for x in(7,20):
        if mode=='happy': c.px([(x,8),(x+1,7),(x+2,7),(x+3,7),(x+4,8)],K)
        else: c.r(x,6,x+4,10,W);c.px([(x,6),(x+4,6),(x,10),(x+4,10)],g);c.r(x+1+look,7,x+2+look,9,K)
    c.px([(5,16),(6,17),(26,16),(25,17)],K);c.r(7,18,24,18,K)
    c.px([(14,14),(17,14)],dk)
    if mode=='happy': c.r(5,15,6,15,h('FF8FA8'));c.r(25,15,26,15,h('FF8FA8'))
    if tongue:
        t=h('FF4D7A');c.r(13,18,18,19,h('8E1230'));c.l([(16,18),tongue],t,2);x,y=tongue;c.r(x-1,y-1,x+1,y+1,t)
    if fly:
        x,y=fly;c.r(x,y,x+2,y+1,K);w=h('D5E6FF')
        c.px([(x,y-1),(x+2,y-1)] if wing else [(x-1,y-1),(x+3,y-1),(x-1,y),(x+3,y)],w)
    return c.im
save('frog',[(frog((1,3),look=0),160),(frog((3,1),look=0,wing=1),160),(frog((7,2),wing=1),160),(frog((14,1),look=1),160),(frog((19,2),look=1,wing=1),160),(frog((25,1),look=2),160),(frog((27,4),look=2,wing=1),260),(frog((27,4),(23,10),look=2),70),(frog((27,4),(28,5),look=2,wing=1),130),(frog(None,(23,10),look=2),70),(frog(mode='happy',puff=1),350),(frog(mode='happy'),250),(frog(mode='happy',puff=1),250),(frog(),400)])

# ghost: floats, then BOO
def ghost(dy,ph,mode='n'):
    w,sh=h('F4F6FF'),h('B9C2EE')
    c=C();y=dy
    c.e(6,3+y,25,22+y,w);c.r(6,13+y,25,25+y,w)
    for i in range(20):
        k=((i+ph)%7); d=[0,1,2,2,1,0,-1][k]
        c.l([(6+i,25+y),(6+i,25+y+d)],w)
    c.r(23,12+y,25,24+y,sh)
    if mode=='boo': c.p([(6,17+y),(1,9+y),(3,8+y),(8,13+y)],w);c.p([(25,17+y),(30,9+y),(28,8+y),(23,13+y)],w)
    else: c.r(3,16+y,6,18+y,w);c.r(25,16+y,28,18+y,sh)
    c.outline(h('4A4F86'))
    pk=h('FF9DBB')
    if mode=='boo':
        for x in(10,18): c.r(x,8+y,x+3,12+y,K);c.r(x,8+y,x+1,9+y,W)
        c.e(12,15+y,19,22+y,K);c.r(14,19+y,17,21+y,h('FF4D6D'))
    elif mode=='blink':
        c.r(10,12+y,12,12+y,K);c.r(19,12+y,21,12+y,K);c.r(15,16+y,16,16+y,K)
    elif mode=='giggle':
        for x in(10,19): c.px([(x,12+y),(x+1,11+y),(x+2,12+y)],K)
        c.r(13,15+y,18,15+y,K);c.r(14,16+y,17,17+y,h('FF4D6D'))
    else:
        for x in(10,19): c.r(x,10+y,x+2,13+y,K);c.px([(x,10+y)],W)
        c.r(15,16+y,16,17+y,K)
    if mode!='boo': c.r(8,15+y,9,15+y,pk);c.r(22,15+y,23,15+y,pk)
    return c.im
save('ghost',[(ghost(1,0),200),(ghost(0,1),200),(ghost(0,2),200),(ghost(1,3),200),(ghost(2,4,'blink'),160),(ghost(2,5),200),(ghost(1,6),200),(ghost(0,0),250),(ghost(-1,1,'boo'),130),(ghost(0,2,'boo'),130),(ghost(-1,3,'boo'),130),(ghost(0,4,'boo'),400),(ghost(1,5,'giggle'),200),(ghost(2,6,'giggle'),200),(ghost(1,0,'giggle'),200),(ghost(2,1,'giggle'),200)])

# robot: scans, falls in love, short-circuits
def robot(mode,look=0,lamp='FF3B3B',arms=0,dx=0):
    m,dk,li=h('9FB4C7'),h('5E7488'),h('D3E0EA');cy=h('3DF2E0');scr=h('14233A')
    c=C()
    c.r(15,3,16,6,dk);c.r(14,1,17,3,h(lamp))
    c.r(6,6,25,20,m);c.r(6,6,25,7,li);c.r(4,11,5,15,dk);c.r(26,11,27,15,dk)
    c.r(13,21,18,21,dk);c.r(9,22,22,28,m);c.r(9,22,22,22,li);c.r(10,29,13,30,dk);c.r(18,29,21,30,dk)
    if arms: c.l([(8,24),(4,24),(4,19)],dk,2);c.l([(23,24),(28,24),(28,19)],dk,2);c.r(2,17,5,18,h('F2B632'));c.r(26,17,29,18,h('F2B632'))
    else: c.r(6,23,7,27,dk);c.r(24,23,25,27,dk);c.r(5,27,7,28,h('F2B632'));c.r(24,27,26,28,h('F2B632'))
    c.outline();c.r(8,9,23,18,scr)
    if mode=='heart':
        for x in(9,18): c.art(x,10,BIGHEART,{'X':h('FF2E93')})
        c.px([(13,16),(18,16)],cy);c.r(14,17,17,17,cy)
    elif mode=='zap':
        for x in(9,18):
            for i in range(5): c.px([(x+i,10+i),(x+4-i,10+i)],h('FFE93B'))
        c.px([(x,17-(x%2)) for x in range(11,21)],h('FFE93B'))
        for p in([(2,4),(3,5),(2,6),(3,7)],[(29,3),(28,4),(29,5),(28,6)],[(10,2),(11,3),(10,4)],[(21,1),(20,2),(21,3)]): c.px(p,h('FFE93B'))
    elif mode=='blink': c.r(10,13,13,13,cy);c.r(18,13,21,13,cy);c.r(13,16,18,16,cy)
    else:
        c.r(10+look,11,12+look,14,cy);c.r(19+look,11,21+look,14,cy);c.r(13,16,18,16,cy)
    c.r(13,24,18,26,scr);c.px([(14+(look+1)*1,25)],h('FF3B3B'));c.px([(17,25)],h('6CFF5A'))
    if dx:
        n=Image.new('RGBA',(32,32),(0,0,0,0));n.paste(c.im,(dx,0));return n
    return c.im
R,D='FF3B3B','7A1A1A'
save('robot',[(robot('n',0,R),400),(robot('blink',0,D),130),(robot('n',0,R),250),(robot('n',-1,D),350),(robot('n',1,R),350),(robot('n',0,D),200)]+[(robot('heart',0,a,1),220) for a in('FF2E93','FFB3DA','FF2E93','FFB3DA')]+[(robot('zap',0,'FFE93B',1,d),90) for d in(1,-1,1,-1,1,-1)]+[(robot('blink',0,D),500)])

# octopus: wiggles, waves, blows bubbles
def octo(ph,wave=0,mode='n',bub=()):
    b,dk,li=h('E0559A'),h('A62F74'),h('FF9CCB')
    c=C()
    for i,x in enumerate((5,10,19,24)):
        s=1 if (i+ph)%2 else -1
        if wave and i==3: continue
        c.l([(x+1,19),(x+1,23)],b,3);c.r(x+s,23,x+2+s,26,b);c.r(x+(s*2 if i in(0,3) else s),27,x+2+(s*2 if i in(0,3) else s),28,b)
        c.px([(x+1+s,25),(x+1+s,27)],li)
    c.r(14,20,17,24+ph,dk)
    if wave:
        c.r(23,20,30,22,b)
        if wave==1: c.r(29,8,30,20,b);c.px([(30,10),(30,13),(30,16)],li)
        else: c.r(29,14,30,20,b);c.px([(30,15),(30,18)],li)
    c.e(5,4,26,21,b);c.r(7,16,24,21,b);c.outline()
    c.r(9,6,11,7,li);c.r(8,8,9,9,li);c.px([(20,6),(22,8),(18,5)],dk)
    for x in(9,18):
        if mode=='happy': c.px([(x,14),(x+1,13),(x+2,13),(x+3,14)],K)
        else: c.r(x,11,x+3,15,W);c.r(x+1,12,x+2,15,K);c.px([(x+1,12)],W)
    if mode=='o': c.r(15,17,16,19,K)
    elif mode=='happy': c.r(13,17,18,17,K);c.r(14,18,17,19,h('7A0F3E'))
    else: c.px([(13,17),(18,17)],K);c.r(14,18,17,18,K)
    c.px([(7,16),(8,16),(23,16),(24,16)],li)
    for x,y,s in bub:
        q=h('BFEFFF')
        if s==1:c.px([(x+1,y),(x,y+1),(x+2,y+1),(x+1,y+2)],q)
        else:c.d.ellipse((x,y,x+4,y+4),outline=q);c.px([(x+1,y+1)],W)
    return c.im
save('octopus',[(octo(0),250),(octo(1),250),(octo(0),250),(octo(1,1,'happy'),200),(octo(0,2,'happy'),200),(octo(1,1,'happy'),200),(octo(0,2,'happy'),200),(octo(1),250),(octo(0,0,'o',[(1,14,1)]),220),(octo(1,0,'o',[(0,9,1),(28,13,1)]),220),(octo(0,0,'o',[(0,4,2),(28,8,1)]),220),(octo(1,0,'n',[(1,0,2),(27,2,2)]),220),(octo(0,0,'n',[(26,0,2)]),220)])

# ufo: beams up a cow
COW=['K.....W..','WKWWWWWKW','PWKKWWWK.','.WWKWKWW.','.K.K.K.K.']
def ufo(l,dy=0,beam=0,cow=None,face='n',grass=True):
    m,dk,gl,al=h('AEB6D0'),h('6A7396'),h('9BE8FF'),h('7BE04A')
    c=C();y=dy
    c.e(9,1+y,22,14+y,gl)
    c.e(12,4+y,19,11+y,al);c.r(14,9+y,17,11+y,al)
    c.e(2,8+y,29,16+y,m);c.r(6,9+y,25,9+y,h('DDE2F2'));c.e(9,13+y,22,18+y,dk);c.outline()
    if face=='happy': c.px([(13,7+y),(14,6+y),(17,6+y),(18,7+y)],K)
    else: c.r(13,6+y,14,7+y,K);c.r(17,6+y,18,7+y,K)
    c.px([(11,4+y),(12,3+y)],W)
    ls=[h('FF3B3B'),h('FFE93B'),h('6CFF5A')]
    for i,x in enumerate((5,10,15,20,25)): c.r(x,12+y,x+1,13+y,ls[(i+l)%3])
    n=C()
    if beam:
        t=19+y;b1,b2=h('FFF79A'),h('FFE24D')
        for yy in range(t,31):
            w=5+(yy-t)//2+1; n.r(16-w,yy,15+w,yy,b2 if (yy+l)%3==0 else b1)
    if grass: n.r(4,31,27,31,h('3FA535'));n.px([(5,30),(9,30),(22,30),(26,30)],h('3FA535'))
    if cow is not None: n.art(12,cow,COW,{'K':K,'W':W,'P':h('FF9DBB')})
    n.im.alpha_composite(c.im); return n.im
save('ufo',[(ufo(0,0,0,26),250),(ufo(1,1,0,26),250),(ufo(2,0,0,26),250),(ufo(0,0,1,26),200)]+[(ufo(i,0,1,26-2*i),160) for i in range(1,6)]+[(ufo(0,0,1,None),160),(ufo(1,0,0,None,'happy'),250),(ufo(2,1,0,None,'happy'),250),(ufo(0,0,0,None,'happy'),250),(ufo(1,1,0,None,'happy'),250)])
