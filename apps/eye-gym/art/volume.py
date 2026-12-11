"""Turn the actual, separately drawn anatomical parts about their common ground plane."""
from math import cos, sin, pi, sqrt
from PIL import Image, ImageDraw
from silhouettes import Studio, cat, dog
from variety import CAT, DOG, warp

SIZE=162
S=SIZE/100
RING=[(cos(i*pi/8),sin(i*pi/8)) for i in range(16)]


def reclining(mask,pose):
    size=mask.width
    box=(int(.05*size),int(.15*size),int(.99*size),int(.87*size))
    part=mask.crop(box)
    w,h=part.size
    nw,nh=(int(w*.74),int(h*.84)) if pose=='sit' else (w,int(h*.55))
    out=Image.new('L',mask.size)
    out.paste(part.resize((nw,nh),Image.Resampling.LANCZOS),(box[0]+(w-nw)//2,box[3]-nh))
    return out


def model(role, pose):
    spec=(CAT if role=='cat' else DOG).get(pose,(pose,))
    base,*knobs=spec
    folded=role=='hound' and base in ('sit','lie')
    parts=[]
    Studio.recorder=parts
    try:(cat if role=='cat' else dog)('' if folded else base)
    finally:Studio.recorder=None
    slices=[]
    head=None
    for layer,kind,offset in parts:
        if folded:layer=reclining(layer,base)
        if knobs:layer=warp(layer,knobs,False)
        small=layer.resize((100,100),Image.Resampling.LANCZOS)
        if kind=='head':head=small.point(lambda p:255 if p>115 else 0).getbbox()
        pix=small.load()
        for x in range(100):
            start=None
            for y in range(101):
                solid=y<100 and pix[x,y]>=110
                if solid and start is None:start=y
                elif not solid and start is not None:
                    ry=(y-start)/2
                    radius=min(13,ry*1.15) if kind=='body' else min(10,ry*1.05) if kind=='head' else min(3.3 if kind=='limb' else 2.6,ry*.82)
                    depth=offset or 0
                    if kind=='tail' and x<26: depth=-13*(1-x/26)**1.2
                    slices.append((x+.5,(y+start)/2,depth,ry,max(.55,radius),kind))
                    start=None
    return slices,head


def render(model, index, role, pose):
    slices,head=model
    yaw=index*pi/16
    c,s=cos(yaw),sin(yaw)
    mask=Image.new('L',(SIZE,SIZE))
    draw=ImageDraw.Draw(mask)
    # Rival limbs stay on opposite sides of the body, including end-on views.
    ordered=sorted(slices,key=lambda q:(q[0]-50)*s+q[2]*c)
    for x,y,z,ry,rz,kind in ordered:
        cx=50+(x-50)*c-z*s
        cy=y+(x-50)*s*.17+z*c*.14
        ring=[]
        for u,v in RING:
            lateral=-rz*s*u
            edge=1 if lateral>=0 else -1
            if abs(s)<.001:edge=1 if u>=0 else -1
            ring.append(((cx+lateral+edge*(.62*abs(c)+.12))*S,
                         (cy+ry*v+rz*c*.14*u)*S))
        # Luminance separates distant limbs without outlining the torso.
        shade=155 if kind=='limb' and z*c < -1 else 195 if kind=='tail' and abs(s)>.35 else 245
        draw.polygon(ring,fill=shade)
    # Keep the paired ears lateral in 3D. A near-facing muzzle occludes the chest;
    # a rear-facing animal only shows the backs of its ears.
    if head and abs(s)>.22:
        l,t,r,b=head
        hx=l+(r-l)*(.59 if role=='cat' else .49)
        hy=t+(b-t)*.56
        def point(forward,vertical,lateral):
            wx=hx+forward
            return ((50+(wx-50)*c-lateral*s)*S,(hy+vertical+(wx-50)*s*.17+lateral*c*.14)*S)
        def poly(coords,fill):draw.polygon([point(*p) for p in coords],fill=fill)
        def line(coords,fill,w): draw.line([point(*p) for p in coords],fill=fill,width=max(1,round(w*S)))
        if role=='cat':
            for sign in (-1,1):
                poly([(-1,-2,sign*3),(-3,-15,sign*10),(1,-10,sign*10),(4,-2,sign*8)],235)
                if s>.35:poly([(-2,-6,sign*5.8),(-2,-12.2,sign*8.8),(1,-6,sign*8)],120)
        else:
            for sign in (-1,1):
                poly([(-4,-6,sign*4),(-6,-6,sign*9),(-8,1,sign*12),(-7,3,sign*10),(0,-2,sign*7)],185)
        if s>.33:
            center=point(4,1,0)
            rw=(9 if role=='cat' else 7.3)*S*min(1,abs(s)*1.4)
            rh=(7 if role=='cat' else 8.2)*S
            draw.ellipse((center[0]-rw,center[1]-rh,center[0]+rw,center[1]+rh),fill=220)
            for sign in (-1,1):
                line([(6,-1,sign*3),(6,-2.4,sign*5)],60,1.2)
            poly([(7,1,-2.1),(7,1,2.1),(7,3.3,0)],45)
    return mask
