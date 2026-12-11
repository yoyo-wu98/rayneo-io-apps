"""Cubic outlines and tapered, articulated limbs in a 100-unit drawing square."""
from math import hypot, pi, sin, cos
from PIL import Image, ImageDraw
import re

SIZE = 324
S = SIZE / 100


def cubic(a, b, c, d, t):
    u = 1-t
    return tuple(u**3*i + 3*u*u*t*j + 3*u*t*t*k + t**3*l for i,j,k,l in zip(a,b,c,d))


class Studio:
    recorder = None

    def __init__(self):
        self.leg_offset = None
        self.mask=Image.new('L',(SIZE,SIZE))
        self.draw=ImageDraw.Draw(self.mask)

    def polygon(self, points, ink, kind):
        self.draw.polygon(points, fill=ink)
        if Studio.recorder is not None and ink >= 210:
            part = Image.new('L', self.mask.size)
            ImageDraw.Draw(part).polygon(points, fill=255)
            Studio.recorder.append((part, kind, self.leg_offset))

    def shape(self, path, ink=255, shift=(0,0), part="body"):
        tokens=iter(re.findall(r'[MLCQZ]|-?(?:\d+\.?\d*|\.\d+)',path))
        def pair(): return (float(next(tokens)),float(next(tokens)))
        points=[]
        for op in tokens:
            if op in ('M','L'): points.append(pair())
            elif op=='C':
                a,b,c,d=points[-1],pair(),pair(),pair()
                points.extend(cubic(a,b,c,d,k/14) for k in range(1,15))
            elif op=='Q':
                a,b,c=points[-1],pair(),pair()
                points.extend(tuple((1-t)**2*x+2*(1-t)*t*y+t*t*z for x,y,z in zip(a,b,c))
                              for t in (k/12 for k in range(1,13)))
            elif op=='Z': break
        self.polygon([((x+shift[0])*S,(y+shift[1])*S) for x,y in points],ink,part)

    def stroke(self, joints, ink=255):
        # Interpolate centerline and width together, then offset both edges along the normal.
        curve=[]
        for i in range(len(joints)-1):
            a,b,c,d=joints[max(0,i-1)],joints[i],joints[i+1],joints[min(i+2,len(joints)-1)]
            p=tuple(b0+(c0-a0)/6 for a0,b0,c0 in zip(a,b,c))
            q=tuple(c0-(d0-b0)/6 for b0,c0,d0 in zip(b,c,d))
            curve.extend(cubic(b,p,q,c,k/8) for k in range(8))
        curve.append(joints[-1])
        outer,inner=[],[]
        for i,(x,y,w) in enumerate(curve):
            before,after=curve[max(0,i-1)],curve[min(len(curve)-1,i+1)]
            dx,dy=after[0]-before[0],after[1]-before[1]
            length=hypot(dx,dy) or 1
            nx,ny=-dy*w/(2*length),dx*w/(2*length)
            outer.append(((x+nx)*S,(y+ny)*S))
            inner.append(((x-nx)*S,(y-ny)*S))
        self.polygon(outer+inner[::-1],ink,'limb' if self.leg_offset is not None else 'tail')

    def leg(self, points, far=False):
        self.leg_offset = -5.8 if far else 5.8
        self.stroke(points,218 if far else 255)
        self.leg_offset = None


GAIT_FRAMES = 24

def gait_phase(pose):
    return (int(pose[4:]) - 1) * 8 / GAIT_FRAMES if pose.startswith('step') else 0

def foot(phase):
    phase %= 8
    if phase >= 4:
        # Constant rearward speed exactly cancels forward ground travel in stance.
        return 10 - (phase - 4) * 5, 0
    u = phase / 4
    # Toe-off and landing match stance velocity; the paw clears the ground between.
    return -10 - 20*u + 40*u*u*(3-2*u), -5.5*sin(pi*u)**2


def cat(pose):
    a=Studio()
    sit=pose in ('sit','lift','wash','sit_tail','blink')
    low=pose in ('stalk','crouch')
    leap=pose=='leap'
    p=gait_phase(pose)
    if sit:
        a.shape('M 23 71 C 21 59 24 49 33 43 C 40 38 49 35 54 25 Q 59 20 67 25 C 70 38 64 53 62 67 Q 62 72 68 73 Q 71 76 66 77 L 51 76 Q 43 81 30 77 Z')
        a.stroke([(35,72,9),(24,76,7),(14,75,5),(8 if pose=='sit_tail' else 9,73 if pose=='sit_tail' else 70,3),(3 if pose=='sit_tail' else 10,72 if pose=='sit_tail' else 65,1)])
        a.leg([(56,45,8),(53,56,6),(54,73,3.4),(59,75,3),(61,75,.4)])
        a.stroke([(36,48,1),(44,54,1.5),(46,62,1.3),(42,69,.5)],180)
        if pose in ('lift','wash'):
            a.leg([(59,40,7),(63,51,5),(75,50,3.6),(80,43 if pose=='lift' else 40,4),(82,42 if pose=='lift' else 39,.8)])
        anchor=(58,19 if pose!='wash' else 23)
    else:
        y=7 if low else -3 if leap else .6*sin(p*pi/2)
        # Raised tail springs from the sacrum and becomes fine towards the tip.
        if low or leap:
            a.stroke([(28,45+y,7),(16,44+y,5),(8,40+y,3.2),(2,38+y,1)])
        else:
            a.stroke([(29,44,7),(18,44,5.7),(9,41,4.3),(5,35,3.2),(3,27+2*sin(p*pi/4),1.6),(4,25+2.5*sin(p*pi/4),.4)])
        def back(phase,far):
            travel,rise=foot(phase)
            a.leg([(31,48+y,13),(32+travel*.22,58+y,8),(24+travel*.65,66+rise,4.6),
                   (23+travel,75+rise,3.2),(27+travel,76+rise,3),(29+travel,76+rise,.6)],far)
        def front(phase,far):
            travel,rise=foot(phase)
            a.leg([(64,48+y,10),(62+travel*.35,58+y,6.3),(66+travel*.75,67+rise,3.8),
                   (69+travel,76+rise,3.3),(73+travel,77+rise,3),(75+travel,77+rise,.6)],far)
        if low or leap:
            for joints,far in [
                ([(32,49+y,12),(30,57+y,8),(20,62+y,4),(12,65+y,3),(9,65+y,1)],True),
                ([(64,48+y,9),(69,56+y,6),(80,59+y,3),(90,60+y,1)],True),
                ([(29,47+y,14),(27,56+y,8),(14 if leap else 22,60+y,4),(6 if leap else 19,64+y,3),(3 if leap else 24,64+y,1)],False),
                ([(65,48+y,11),(71,54+y,6),(84 if leap else 72,55+y,4),(92 if leap else 81,54+y,3),(95 if leap else 84,54+y,1)],False)]:
                a.leg(joints,far)
        else:
            back(p+4,True); front(p+1,True)
        a.shape('M 20 47 C 21 39 29 34 39 33 C 52 31 58 35 66 36 Q 72 36 77 33 L 82 42 Q 77 49 73 54 C 68 60 61 59 55 57 C 48 55 44 52 38 52 C 33 52 30 58 25 57 Q 19 55 20 47 Z',shift=(0,y))
        if not low and not leap:
            back(p,False); front(p+4,False)
        anchor=(71,29+y-(2 if pose=='alert' else 0))
    # The muzzle stays short and the ears angle forward independently of the neck.
    a.shape('M 0 11 C 3 8 5 4 7 2 Q 8 1 9 6 Q 13 6 16 4 L 22 0 Q 23 2 20 11 Q 21 14 21 16 L 24 19 Q 24 21 21 21 Q 20 25 16 24 Q 11 26 6 22 Q 2 22 0 26 Z',shift=anchor,part="head")
    return a.mask


def dog(pose):
    a=Studio()
    p=gait_phase(pose)
    bow=pose in ('bow','sniff')
    bound=pose=='bound'
    y=8 if bow else -2 if bound else .7*sin(p*pi/2)
    if pose=='wag':
        a.stroke([(28,43,5.7),(18,42,4),(10,39,2.7),(6,34,1.6),(3,32,.4)])
    else:
        a.stroke([(28,43,5.7),(18,43,4),(11,48,2.7),(6,50 if bow else 54+1.6*sin(p*pi/4),1.6),(2,49 if bow else 54+2.8*sin(p*pi/4),.4)])
    def back(phase,far):
        k,r=foot(phase)
        a.leg([(29,45,12),(33+k*.2,56,8),(24+k*.55,65+r,4.4),(21+k,78+r,2.7),(26+k,79+r,3),(28+k,79+r,.6)],far)
    def front(phase,far):
        k,r=foot(phase)
        a.leg([(62,44+y,9.5),(63+k*.2,57+y,6.3),(65+k*.7,69+r,3.3),(66+k,78+r,2.8),(71+k,79+r,3),(73+k,79+r,.6)],far)
    if bound:
        a.leg([(30,46,12),(26,54,8),(12,55,4),(6,61,3),(2,61,1)],True)
        a.leg([(63,44,10),(72,51,7),(83,46,3),(90,46,1)],True)
    else: back(p+4,True); front(p+1,True)
    a.shape('M 20 45 C 22 37 30 32 38 34 C 49 37 55 37 61 35 Q 67 31 74 22 L 79 26 Q 72 37 71 46 C 71 53 68 58 62 59 C 55 60 54 52 49 48 Q 41 44 36 47 Q 31 55 25 54 Q 20 52 20 45 Z',shift=(0,y*.55))
    if bound:
        a.leg([(29,44,12),(27,52,7),(13,55,4),(5,58,2.8),(2,58,1)])
        a.leg([(63,44,11),(72,49,7),(86,43,3.4),(94,43,3),(96,43,.4)])
    else: back(p,False); front(p+4,False)
    # Long tapered muzzle and folded rose ear distinguish the whippet from the cat.
    shift=(0,15 if bow else -2 if pose in ('listen','alert') else 0)
    a.shape('M 61 43 Q 65 32 71 23 C 73 18 78 17 83 19 Q 86 20 87 23 L 97 26 Q 99 27 97 29 Q 94 31 85 30 Q 81 33 77 32 Q 72 38 70 47 Z',shift=shift,part='head')
    a.shape('M 79 20 Q 74 19 71 22 Q 69 27 66 29 Q 72 30 76 26 Q 79 24 79 20 Z',shift=shift)
    if pose=='pant': a.stroke([(94,29,2.1),(93,32,1.5),(91,32,.5)])
    return a.mask


def swift(pose):
    a=Studio()
    # Scythe wings attach just behind the shoulder; the long outer tail feathers
    # taper independently. The head is small relative to the flight muscles.
    a.shape('M 12 67 L 32 53 C 41 48 53 45 61 45 Q 68 45 73 41 Q 78 38 84 42 Q 86 43 88 46 L 96 48 L 87 49 Q 83 55 74 56 C 61 58 51 57 41 58 L 16 75 L 28 60 Z')
    if pose in ('','call'):
        a.shape('M 48 53 C 42 44 32 27 18 12 C 22 27 27 44 37 51 Q 42 55 48 53 Z',218)
        a.shape('M 65 48 C 53 35 44 24 37 9 C 37 23 39 38 45 47 Q 52 54 65 48 Z')
    elif pose=='move':
        a.shape('M 58 49 C 45 41 30 36 9 33 Q 24 45 41 51 Q 52 54 58 49 Z',220)
        a.shape('M 68 48 C 53 39 36 30 24 21 Q 33 40 47 48 Q 58 54 68 48 Z')
    elif pose=='down':
        a.shape('M 58 51 C 48 57 40 66 33 74 Q 46 68 63 55 Z',225)
        a.shape('M 67 48 Q 62 60 43 79 C 54 76 70 65 73 53 Z')
    else:
        a.shape('M 65 47 C 48 43 32 46 18 49 Q 40 52 54 52 Z')
    if pose=='call': a.shape('M 86 48 L 94 53 L 85 51 Z')
    return a.mask


def spirit(pose):
    a=Studio()
    # A winged seed, with a pear-shaped body, paired leaf wings and two fine roots.
    if pose in ('sleep','curl'):
        wings=['M 41 58 C 23 50 22 42 19 33 Q 33 35 46 52 Z',
               'M 56 54 C 63 38 74 33 84 30 Q 81 44 61 60 Z']
    elif pose in ('reach',''):
        wings=['M 44 54 C 34 35 18 31 7 27 C 10 45 25 57 43 60 Z',
               'M 57 55 C 63 39 78 25 94 21 C 91 41 78 57 59 60 Z']
    else:
        wings=['M 44 54 C 30 46 19 47 9 46 Q 22 63 44 61 Z',
               'M 56 55 C 70 44 81 39 94 39 Q 82 55 60 61 Z']
    for wing in wings: a.shape(wing,220)
    a.shape('M 50 37 C 56 44 64 48 64 57 C 64 66 58 72 51 74 C 42 70 36 65 36 57 C 36 50 44 44 50 37 Z')
    a.stroke([(50,41,2.4),(48,32,2),(49,25,1.2),(51,20,.5)])
    a.shape('M 49 31 Q 36 28 34 18 Q 46 19 49 31 Z')
    a.shape('M 49 29 Q 52 16 65 13 Q 62 24 49 29 Z')
    a.stroke([(49,70,2.7),(48,76,1.8),(44,81,.5)])
    a.stroke([(53,70,2.3),(54,75,1.4),(53,78,.5)])
    if pose in ('sleep','curl'):
        a.stroke([(42,57,.6),(45,58,1.4),(47,57,.4)],0)
        a.stroke([(53,57,.6),(55,58,1.4),(58,56,.4)],0)
    else:
        a.stroke([(45,55,1),(45,58,2),(45,59,.7)],0)
        a.stroke([(55,54,1),(55,57,2),(55,58,.7)],0)
    return a.mask


def paper(pose):
    a=Studio()
    a.shape('M 6 49 L 94 21 L 69 77 Q 68 79 66 78 L 47 65 L 32 77 L 30 58 Z')
    a.shape('M 14 49 L 79 29 L 33 55 Z',0)
    a.shape('M 35 58 L 74 34 L 43 60 L 35 70 Z',0)
    a.shape('M 49 60 L 84 32 L 67 72 Z',0)
    factor={'':1,'move':.83,'bank':.62,'edge':.35}[pose]
    return fold(a.mask,factor,.90,-.435)


def fold(mask, factor, ax, ay):
    xx,yy=ax*ax+ay*ay/factor,ay*ay+ax*ax/factor
    xy=ax*ay*(1-1/factor)
    c=SIZE/2
    return mask.transform(mask.size,Image.Transform.AFFINE,
                          (xx,xy,c*(1-xx-xy),xy,yy,c*(1-xy-yy)),Image.Resampling.BICUBIC)


def leaf(pose):
    a=Studio()
    a.shape('M 18 74 C 23 65 19 52 34 38 C 48 26 62 28 84 15 C 81 25 84 37 75 51 C 62 68 42 70 22 75 Z')
    a.stroke([(10,83,2.4),(21,73,2.2),(37,60,1.9),(55,45,1.6),(75,25,.5)],0)
    a.stroke([(8,85,1),(14,79,2.5),(22,72,3)],255)
    for vein in [[(33,64,1.2),(35,53,1.3),(40,43,.4)],[(48,52,1.2),(51,40,1),(56,34,.4)],
                 [(38,60,1),(50,58,1.5),(62,53,.5)],[(55,46,1),(66,43,1),(72,39,.4)]]:
        a.stroke(vein,0)
    factor={'':1,'move':.88,'fold':.65,'edge':.36}[pose]
    return fold(a.mask,factor,.7071,-.7071)
