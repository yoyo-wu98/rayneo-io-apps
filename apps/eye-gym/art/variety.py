"""Pose studies. Offsets act locally on the neck, spine, foreleg and tail."""
from math import exp
from PIL import Image

# base pose, head down, chin forward, spine lift, front paw lift, tail sweep
CAT = {
    'paw_hover': ('lift',-2,2,3,10,-2), 'paw_bat': ('stalk',2,5,1,13,3),
    'shoulder_rise': ('',3,-1,6,2,-5), 'neck_nuzzle': ('wash',7,-6,1,5,2),
    'nose_low': ('stalk',9,3,2,0,-2), 'scent_air': ('alert',-6,2,-1,0,3),
    'ear_turn': ('alert',-2,-4,1,0,-4), 'chin_up': ('sit',-7,1,0,0,0),
    'paw_touch': ('lift',3,2,0,5,-3), 'paw_reach': ('stalk',2,4,0,9,5),
    'back_arch': ('',5,-3,9,0,7), 'long_stretch': ('crouch',6,8,4,-1,-7),
    'chin_rest': ('sit',10,4,-3,0,-5), 'curl': ('sit',9,-8,1,0,10),
    'flank_groom': ('wash',5,-7,4,2,3), 'ear_wash': ('wash',-4,1,1,8,-4),
    'tail_high': ('',-2,0,2,0,-12), 'tail_hook': ('',1,0,-1,0,10),
    'look_over': ('sit',-3,-8,1,0,-6), 'paw_tuck': ('sit',4,-2,-4,5,0),
    'spring_load': ('crouch',4,-4,-3,2,4), 'land_soft': ('stalk',6,3,0,2,-4),
    'shake_dry': ('alert',1,-3,3,0,6), 'nose_paw': ('lift',5,-2,2,5,2),
}
DOG = {
    'ear_prick': ('listen',-5,3,2,0,-6), 'nose_trace': ('sniff',8,7,-2,2,3),
    'play_invite': ('bow',7,5,5,3,-9), 'foreleg_fold': ('lie',1,-3,0,8,6),
    'nose_low': ('sniff',7,4,0,0,-3), 'scent_air': ('listen',-6,3,1,0,3),
    'ear_turn': ('listen',-1,-4,0,0,7), 'chin_up': ('alert',-8,2,-2,0,0),
    'paw_touch': ('',3,1,0,7,-3), 'paw_reach': ('bow',3,4,0,9,3),
    'back_arch': ('',4,-3,6,0,-5), 'long_stretch': ('bow',6,5,4,-2,4),
    'chin_rest': ('lie',7,5,-2,0,-7), 'curl': ('lie',9,-9,3,0,8),
    'flank_groom': ('sit',6,-8,4,3,2), 'ear_scratch': ('sit',-2,-3,1,9,3),
    'tail_high': ('wag',-2,1,1,0,-8), 'tail_hook': ('wag',1,0,-1,0,9),
    'look_over': ('sit',-4,-8,2,0,-5), 'paw_tuck': ('lie',3,-4,-1,5,2),
    'spring_load': ('bow',5,-4,-3,2,-2), 'land_soft': ('bow',4,4,2,4,1),
    'shake_dry': ('listen',1,-4,2,0,8), 'nose_paw': ('sit',5,1,1,6,0),
}


def warp(mask, knobs, front):
    head, forward, arch, paw, tail = knobs
    size = mask.width
    # Smooth inverse deformation on a small mesh. Contact points stay at ground level.
    def inverse(x,y):
        def weight(cx,cy,rx,ry): return exp(-((x-cx)/rx)**2-((y-cy)/ry)**2)
        nh=weight(50 if front else 78,39,18 if front else 22,19)
        spine=weight(50 if front else 42,41,14 if front else 23,16)
        foot=weight(61 if front else 71,68,14,15)
        tip=weight(42 if front else 9,44,12,19)
        return ((x-forward*nh*(.38 if front else 1)-.4*tail*tip)*size/100,
                (y-head*nh+arch*spine+paw*foot-tail*tip)*size/100)
    mesh=[]
    for y in range(0,100,10):
        for x in range(0,100,10):
            rect=tuple(round(n*size/100) for n in (x,y,x+10,y+10))
            corners=[inverse(x,y),inverse(x,y+10),inverse(x+10,y+10),inverse(x+10,y)]
            mesh.append((rect,tuple(v for point in corners for v in point)))
    return mask.transform(mask.size,Image.Transform.MESH,mesh,Image.Resampling.BICUBIC)

# Airborne silhouettes have no ground contact. Vary wing spread, banking and pitch
# around their center; the scene independently aligns them with their flight path.
AIR_STUDIES = {
 'swallow': [('flare','down'),('reach',''),('level','move'),('soar',''),('dip','tuck'),
             ('skate','move'),('roll','down'),('sweep','tuck'),('sail','move'),('break','down'),
             ('high',''),('low','down'),('listen','call'),('rise',''),('swoop','tuck'),
             ('check','move'),('skim',''),('recover','down'),('taper','tuck'),('spread','')],
 'spirit': [('flare','reach'),('reach_up','reach'),('level',''),('soar','reach'),('dip','curl'),
            ('skate','move'),('roll','curl'),('sweep','move'),('sail',''),('break','sleep'),
            ('high','reach'),('low','curl'),('listen','sleep'),('rise','reach'),('swoop','move'),
            ('check','sleep'),('skim','move'),('recover',''),('taper','curl'),('spread','reach')],
 'leaf': [('flare',''),('reach','move'),('level',''),('soar','move'),('dip','fold'),
          ('skate','fold'),('roll','edge'),('sweep','fold'),('sail',''),('break','edge'),
          ('high','move'),('low','fold'),('catch',''),('rise','move'),('swoop','edge'),
          ('check','fold'),('skim','move'),('recover',''),('taper','edge'),('spread','')],
 'plane': [('flare','move'),('reach',''),('level',''),('soar','move'),('dip','bank'),
           ('skate','edge'),('roll','bank'),('sweep','bank'),('sail',''),('break','edge'),
           ('high','move'),('low','bank'),('catch',''),('rise','move'),('swoop','edge'),
           ('check','bank'),('skim','move'),('recover',''),('taper','edge'),('spread','')],
}
# Longitudinal scale, wing span, sweep (shear), pitch in degrees.
AIR_FRAMES = [(1,1.14,.06,-3),(1.10,.96,-.08,-5),(1.04,.94,0,0),
 (.98,1.08,-.06,-9),(1.07,.78,.13,12),(1.1,.82,-.11,3),(.94,.48,.33,9),
 (1.08,.68,.19,-3),(1.05,1.05,0,-4),(.87,1.15,-.18,8),(.94,1.1,.08,-10),
 (1.08,.84,-.06,7),(.96,1.07,.09,3),(1.02,.95,.12,-12),(1.13,.66,-.16,14),
 (.9,1.04,.17,5),(1.1,.75,0,-1),(.96,1.09,-.12,-5),(1.06,.54,-.1,1),(.91,1.17,.1,-2)]


EXTRA = {
    'swallow': [('wing_catch','down',(.95,1.12,.08,2)), ('half_tuck','move',(1.06,.81,-.13,4)),
                ('climb_beat','',(1.03,1.13,-.1,-4)), ('fan_brake','down',(.9,1.19,.12,3))],
    'spirit': [('bud_close','curl',(.85,.94,.05,5)), ('bud_open','reach',(1.13,.97,-.07,-2)),
               ('root_trail','move',(.96,1.14,-.13,-1)), ('wing_cup','sleep',(.9,1.05,.12,3))],
    'leaf': [('rim_curl','fold',(.91,1.04,.14,3)), ('wind_catch','',(1.09,1.09,-.12,-4)),
             ('stem_lead','edge',(1.04,.82,.2,6)), ('cup','move',(.93,1.07,-.16,-2))],
    'plane': [('bank_in','move',(1.03,.93,.1,2)), ('knife_edge','edge',(1.03,.76,.08,2)),
              ('level_out','',(.99,1.04,-.03,-1)), ('nose_trim','bank',(1.04,.95,-.07,-3))],
}
for role, entries in EXTRA.items():
    AIR_STUDIES[role].extend((name, base) for name,base,_ in entries)

def air_study(role,pose,paint):
    names=[key for key,_ in AIR_STUDIES[role]]
    if pose not in names:return paint(pose)
    i=names.index(pose)
    mask=paint(AIR_STUDIES[role][i][1])
    sx,sy,skew,pitch = AIR_FRAMES[i] if i < len(AIR_FRAMES) else EXTRA[role][i-len(AIR_FRAMES)][2]
    c=mask.width/2
    a,b,e=1/sx,skew,1/sy
    mask=mask.transform(mask.size,Image.Transform.AFFINE,(a,b,c*(1-a-b),0,e,c*(1-e)),Image.Resampling.BICUBIC)
    return mask.rotate(pitch,Image.Resampling.BICUBIC)
