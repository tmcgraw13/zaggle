import math,os
from draw4 import *
def dog(mode='n',tail=0,ear=0,tongue=0,hy=0,paw=0,bark=0,hearts=0):
    g,d,l,ll=h('858B99'),h('555B6B'),h('DDE0E8'),h('FFFFFF');c=C()
    # tail, haunch, body, legs
    c.l([(5,23),(2+tail,16)],g,3)
    c.e(3,18,16,30,g);c.p([(8,20),(12,13),(21,14),(21,27),(10,28)],g)
    c.r(17,20,20,30,l);c.r(5,28,13,30,l)
    if paw:c.l([(21,21),(26,20-paw)],l,3)
    else:c.r(21,21,23,30,l);c.r(22,29,25,30,l)
    c.p([(17,16),(22,16),(22,23),(18,22)],l);c.outline()
    c.d.arc((5,20,15,30),200,320,fill=d);c.r(10,15,14,16,d);c.r(20,22,20,28,h('B4B9C6'));c.px([(8,30),(11,30),(18,30)],h('9BA1B0'))
    # head: skull, long square muzzle with a beard hanging off it
    H=C();H.r(10,4,21,14,g);H.r(11,3,20,4,g);H.r(19,8,29,12,l);H.r(18,11,28,16,l);H.r(19,16,27,18,l)
    if bark:H.r(18,15,27,20,l)
    H.outline();H.r(12,4,18,5,d)
    H.p([(9,2-ear),(15,3-ear),(14,6),(11,11-ear*2),(8,9-ear*2)],d);H.l([(8,2-ear),(15,2-ear)],K);H.l([(7,3-ear),(7,9-ear*2)],K);H.l([(8,10-ear*2),(11,12-ear*2)],K);H.l([(12,11-ear*2),(15,6)],K)
    H.r(27,7,30,9,K);H.px([(28,7)],h('7B8190'))
    if mode=='love':H.art(17,7,HEART,{'X':h('FF2E93')})
    elif mode=='shut':H.r(18,8,20,8,K)
    elif mode=='happy':H.px([(17,9),(18,8),(19,8),(20,9)],K)
    else:H.r(18,7,19,9,K);H.px([(18,7)],W)
    H.r(17,5,23,6,ll);H.px([(22,7),(23,7),(24,6)],ll)                                 # bushy brow
    if bark:H.r(20,13,28,15,K);H.r(21,14,26,15,h('D9446B'));H.px([(26,13),(23,13)],W)
    else:H.l([(20,13),(28,13)],K);H.px([(19,12)],K)
    for x in(20,22,24,26):H.px([(x,16),(x,17)],h('B4B9C6'))
    if tongue:H.r(23,14,25,15+tongue,h('FF6F91'));H.px([(24,14),(24,15)],h('D9446B'))
    c.im.alpha_composite(shift(H.im,0,hy))
    c.r(12,15+hy,18,16+hy,h('E23B3B'));c.r(17,17+hy,18,18+hy,h('FFC93B'))
    n=C()
    if bark:n.l([(30,3),(31,1)],W);n.px([(31,11),(31,17)],W)
    for i in range(hearts):n.art((24,28,20)[i],(0,3,0)[i]-0,HEART,{'X':h('FF2E93')})
    return over(c.im,n.im)
save('dog',[(dog(tail=i%2),240) for i in range(4)]+[(dog('shut'),130),(dog(),250),(dog(ear=1,hy=-1),400)]+[(dog(ear=1,hy=-1,bark=1),130),(dog(),130)]*2+[(dog(ear=1),250)]+[(dog('happy',i%2*2,0,1+i%2),130) for i in range(8)]+[(dog('happy',i%2*2,1,1,paw=(2,5)[i%2]),180) for i in range(6)]+[(dog('love',i%2*2,i%2,1,hearts=1+i%2),170) for i in range(6)])

LIT=['FF3B4E','FFD93B','4AA8FF','FF7DDB','FFFFFF']
B=[(12,9),(18,11),(9,16),(15,14),(21,17),(12,21),(18,20),(7,24),(24,24),(14,25),(20,25)]
def xmas(ph=0,mode='n',sway=0,flash=0,snow=None,gift=0):
    g,d,l=h('1F8A46'),h('12612F'),h('4CBF6B');c=C();s=sway
    c.r(14,26,17,30,h('8A5A2B'))
    for (y0,y1,w,o) in((16,27,14,0),(9,20,11,s),(3,13,7,s*2)):
        t=C();t.p([(15+o,y0),(16+o,y0),(16+w+o,y1),(15-w+o,y1)],g)
        for x in range(15-w+o,17+w+o,4):t.r(x+1,y1,x+2,y1+1,g)
        t.outline();t.l([(17+o,y0+2),(14+w+o,y1-1)],d,2);t.l([(14+o,y0+3),(11+o-w//3,y0+8)],l);t.r(16-w+o,y1-1,13+w+o,y1-1,d);c.im.alpha_composite(t.im)
    for y,w,o in((11,5,s*2),(18,8,s),(25,11,0)):                          # tinsel swags
        for x in range(-w,w+1):c.px([(15+x+o,y-1+round(1.6*(1-(x/w)**2)))],h('FFE08A'))
    for i,(x,y) in enumerate(B):
        o=s*2 if y<13 else s if y<20 else 0;q=h(LIT[(i+ph)%5]);on=flash or (i+ph)%3
        c.r(x+o,y,x+1+o,y+1,q if on else h('0D4A24'))
        if on:c.px([(x+o,y)],W)
    if mode!='none':
        c.r(10+s,14,21+s,19,g)
        if mode=='happy':happy(c,11+s,14);happy(c,17+s,14);c.r(14+s,17,17+s,17,K);c.r(15+s,18,16+s,18,h('FF6F7F'))
        elif mode=='shut':c.r(12+s,15,13+s,15,K);c.r(18+s,15,19+s,15,K);c.px([(14+s,17),(17+s,17),(15+s,18),(16+s,18)],K)
        else:eyes(c,12+s,18+s,14);c.px([(14+s,17),(17+s,17),(15+s,18),(16+s,18)],K)
        c.px([(11+s,17),(20+s,17)],h('FF8FA0'))
    x=15+s*2;Y=h('FFE93B')                                                # star
    c.r(x,0,x+1,5,Y);c.r(x-2,2,x+3,3,Y);c.px([(x-1,4),(x+2,4)],Y);c.px([(x,2)],W)
    if flash:
        for a,b_ in((x-5,1),(x+6,1),(x-4,5),(x+5,5)):c.px([(a,b_)],h('FFF6B0'))
    def box(bx,col,rib,up):
        c.r(bx,26,bx+7,31,K);c.r(bx+1,27,bx+6,30,h(col));c.r(bx+3,27,bx+4,30,h(rib));c.r(bx,25-up,bx+7,26-up,K);c.r(bx+1,25-up,bx+6,25-up,h(rib));c.px([(bx+2,24-up),(bx+5,24-up)],h(rib))
        if up:spark(c,bx+3,21-up,'FFE93B')
    box(1,'E23B4E','FFE08A',gift);box(23,'3F7BE8','FFFFFF',0)
    if snow is not None:
        for i in range(9):c.px([((i*11+3+snow//2)%32,(i*7+snow*3)%31)],W)
    return c.im
save('christmas',[(xmas(i,snow=i),230) for i in range(6)]+[(xmas(6,'shut',snow=6),140)]+[(xmas(i,'happy',(1,0,-1,0)[i%4],i%2,snow=i+7),170) for i in range(12)]+[(xmas(i,'happy',0,1,i+19,1+i%2),200) for i in range(5)])
