"""Articulated urethane fairings on captive hinge pins."""
from math import sin, cos, pi
from mathutils import Vector
from shell import (X,Y,Z,GOLD,LIP,RUBBER,INK,ALLOY,WHITE,SIGNAL,
                   bolt,target,orient,mix,interpolate)


def _position(rig,bone):
    return rig.data.bones[bone].head_local*1000


def _hinge(m,p,a,r):
    m.pod(RUBBER,p,r,r,r*.91,a,n=24,power=.86)
    m.profile(INK,p,a,[(r*.45,r*.69),(r*.63,r*.8),(r*.86,r*.81),(r*.94,r*.75),(r*.96,r*.68)],32)
    m.disc(ALLOY,p+a*(r*.94),a,r*.63,2,.75)
    target(m,p+a*(r*.99),a,r*.47,a.cross(Z).normalized())
    m.disc(INK,p-a*(r*.92),-a,r*.52,3,1)
    bolt(m,p-a*(r*.99),-a,5)


def _limb(m,base,end,bone,side,rows):
    s = 1 if side=='.L' else -1
    u,v,d = orient(end-base,X*s)
    length = (end-base).length
    def weights(p):
        return mix(bone+side,bone+'Twist'+side,((p-base).dot(d)/length-.31)*3.2)
    m.bind = weights
    m.profile(GOLD,base,d,rows,32,.92,u)
    # Split between front/rear tools; two recessed fasteners key the service side.
    def lateral(t,angle=0):
        a,b,h,k = interpolate(rows,t)
        return base+d*t + u*(a*cos(angle)+h)+v*(b*sin(angle)+k)
    m.pipe(LIP,[lateral(z[0]) for z in rows],1.22)
    for t in (rows[2][0]+11,rows[-3][0]-11):
        bolt(m,lateral(t)+u*.45,u,3.55)
    for idx in (1,-2):
        z = rows[idx][0]
        a,b,h,k = rows[idx][1:]
        m.profile(LIP,base+d*z+u*h+v*k,d,[(-1,a+.6,b+.6),(1,a+.6,b+.6)],32,.92,u)
    # Coaxial captive collar at either end.
    for row,axis in [(rows[0],-d),(rows[-1],d)]:
        z,a,b,h,k=row
        p = base+d*z+u*h+v*k
        m.profile(RUBBER,p,axis,[(-4,a,b),(1,a+1,b+1),(6,a+1,b+1),(8,a-2,b-2),(22,a-4,b-4)],24)
        m.disc(INK,p+axis*9,axis,a-2,5,1)
    if bone in ('Arm','Shin'):
        # Longitudinal lot number + asymmetric reference ticks on the outer face.
        angle = .76*s
        radial = (u*cos(angle)+v*sin(angle)).normalized()
        baseline = d.cross(radial)
        def print_surface(p):
            t = (p-base).dot(d)
            a,b,h,k = interpolate(rows,t)
            # Superellipse intersection with a ray from the shell's local axis.
            center = base+d*t+u*h+v*k
            r = (p-center).normalized()
            scale = (abs(u.dot(r)/a)**(2/.92)+abs(v.dot(r)/b)**(2/.92))**(-.92/2)
            return center+r*(scale+.84)
        station = 107 if bone=='Arm' else 133
        p = lateral(station,angle)
        m.decal(INK,p,radial,-d*s,'G11 / 06' if bone=='Arm' else '11  /  L' if s>0 else '11  /  R',9,print_surface)
        for i in range(7):
            t = station+39+i*5
            tick = lateral(t,angle)
            size = 8 if not i%3 else 4
            m.pipe(INK,[print_surface(tick+baseline*q) for q in (-size,0,size)],.8,5)
    return u,v,d


def _hand(m,rig,hand_frame,s,side):
    wrist,down,across,dorsal = hand_frame(s)
    m.bind = 'Hand'+side
    def p(l,w,h):
        return wrist+down*l+across*w+dorsal*h
    # Under-glove and asymmetric metacarpal shield.
    m.profile(RUBBER,wrist,down,[(-12,23,21),(5,25,19),(22,30,18),(52,38,16),(76,39,15),(88,39,14),(96,29,9)],24,.84,across)
    m.profile(GOLD,wrist,down,[(6,27,21),(11,31,23),(26,35,23,-2,0),(52,42,21,-1,0),(72,43,19),(81,41,17),(86,38,12)],24,.75,across)
    m.pod(GOLD,p(41,-23,-10),16,16,31,down,across,n=14)
    m.pod(RUBBER,p(50,12,-16),20,6,25,down,across,n=14)
    m.disc(INK,p(49,0,20),dorsal,12,3,1)
    bolt(m,p(49,0,23),dorsal,5)
    for w in (-26,-11,11,26):
        h = (1-abs(w/42)**(2/.75))**(.75*.5)
        m.pipe(LIP,[p(60,w,20.2*h),p(72,w,19.1*h),p(81,w,17*h)],1)
    for name,r in [('Thumb',12),('Index',10.2),('Middle',10.1),('Ring',9.7),('Pinky',8.9)]:
        for phalanx in (1,2,3):
            bn = f'{name}{phalanx}{side}'
            b = rig.data.bones[bn]
            start,end = b.head_local*1000,b.tail_local*1000
            u,v,d = orient(end-start,across)
            length = (end-start).length
            radius = r * (1-(phalanx-1)*.08)
            m.bind = bn
            # Flexible ridged socket and a rigid slip shell per individual bone.
            m.profile(RUBBER,start,d,[(-radius*.9,radius*.48),(-radius*.54,radius*.85),(-3,radius*.85),(-1,radius),(1,radius),(2,radius*.85),(4,radius*.92),(6,radius*.83)],12)
            tip = phalanx==3
            a = length-(6 if tip else 4)
            rows = [(4,radius*.81),(5.5,radius*.98),(a-2,radius*.92),(a,radius*.84)]
            if tip: rows += [(length-2,radius*.62),(length,radius*.2)]
            m.profile(GOLD,start,d,rows,12,.87,u)
            if tip:
                m.pod(INK,start+d*(length*.53)-dorsal*(radius*.72),radius*.69,radius*.3,length*.37,d,u,n=10,steps=6)
            if phalanx==2:
                m.disc(INK,start+u*radius*.84,u,radius*.44,1,n=10)


def limbs(m,rig,hand_frame):
    for s,side in [(1,'.L'),(-1,'.R')]:
        shoulder,elbow,wrist,hip,knee,ankle = [_position(rig,name+side) for name in ('Arm','Forearm','Hand','Thigh','Shin','Foot')]
        m.bind = 'Clavicle'+side
        m.profile(RUBBER,shoulder,s*X,[(-79,57),(-44,66),(-26,65),(-10,57)])
        m.bind = 'Arm'+side
        u,v,d = orient(elbow-shoulder,X*s)
        m.pod(RUBBER,shoulder,61,61,61,d,n=32)
        m.profile(GOLD,shoulder,d,[(-64,23),(-56,41),(-43,54),(-25,64),(-6,69),(21,69),(35,65),(48,59),(53,53)],32)
        m.disc(INK,shoulder+u*59,u,37,8,2,32)
        target(m,shoulder+u*68,u,30,s*Y)
        for theta in (-1,1):
            bolt(m,shoulder+u*57+v*(theta*39),u,3.5)
        m.disc(INK,shoulder+d*51,d,55,9,2,32)
        _limb(m,shoulder,elbow,'Arm',side,[
            (62,49,49,0,0),(66,53,53,0,0),(84,55,55,0,0),(121,55,58,0,-s),
            (150,53,59,-1,2*s),(183,50,54,-2,2*s),(212,46,48,-1,0),(251,40,41,0,0),
            (263,40,41,0,0),(267,37,38,0,0)])
        m.bind = 'Forearm'+side
        _hinge(m,elbow,orient(wrist-shoulder,X*s)[0],45)
        u,v,d = _limb(m,elbow,wrist,'Forearm',side,[
            (43,39,39,0,0),(47,43,44,0,0),(63,46,47,0,0),(86,46,48,-1,s*2),
            (118,43,46,-2,s*2),(149,39,42,-2,s*2),(191,32,37,-1,s),
            (216,30,34,0,0),(227,30,34,0,0),(231,27,31,0,0)])
        # Red index band immediately proximal to wrist; split metal watch collar.
        m.profile(SIGNAL,elbow,d,[(201,32.4,36.6),(209,31.9,36)],32,.92,u)
        m.profile(INK,wrist,d,[(-21,29),(-19,32),(-9,32),(-7,29),(6,26)],24)
        m.disc(ALLOY,wrist-d*16,d,32.5,2,.6)
        _hand(m,rig,hand_frame,s,side)
        m.bind = 'Thigh'+side
        m.pod(RUBBER,hip,82,89,85)
        _limb(m,hip,knee,'Thigh',side,[
            (60,78,87,0,0),(70,81,91,0,0),(115,80,89,0,0),(163,76,82,0,0),
            (216,69,73,0,0),(275,61,65,0,0),(319,56,59,0,0),
            (347,54,55,0,0),(353,51,52,0,0)])
        m.bind = 'Shin'+side
        _hinge(m,knee,s*X,62)
        m.profile(INK,knee-Y*41,Z,[(-43,21,10),(-27,37,23),(5,43,28),(28,39,23),(44,29,11)],20,.76)
        for z in (-12,0,12):
            m.pipe(RUBBER,[knee+Vector((x,-69+.0042*x*x+.16*abs(z),z)) for x in range(-24,25,6)],2.1)
        _limb(m,knee,ankle,'Shin',side,[
            (64,47,47,0,0),(69,51,52,0,0),(90,54,57,0,-4*s),(117,55,61,0,-11*s),
            (148,55,64,0,-17*s),(176,53,62,-1,-18*s),(206,49,57,-1,-16*s),
            (244,43,49,0,-11*s),(289,37,40,0,-6*s),(328,35,36,0,-2*s),
            (358,36,36,0,0),(363,33,33,0,0)])
        m.profile(RUBBER,ankle,-Z,[(-65,36),(-53,39),(-37,39),(-3,34),(15,30)])
