import sys
from PIL import Image
fs=sys.argv[2:];N=8;S=190
o=Image.new('RGB',(N*S,len(fs)*S),(120,130,160))
for r,f in enumerate(fs):
    im=Image.open(f);n=im.n_frames
    im.seek(0);print(f.split('/')[-1],im.size,n,im.info.get('duration'),im.info.get('transparency'),im.info.get('loop'))
    for c in range(N):
        im.seek(c*n//N);a=im.convert('RGBA').resize((S,S));o.paste(a,(c*S,r*S),a)
o.save(sys.argv[1])
