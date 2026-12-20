"""Articulated base layer, sewn vest, load webbing and belted work shorts."""
from math import sin,cos,pi,tau,exp
from mathutils import Vector
from shell import (X,Y,Z,GOLD,RUBBER,INK,ALLOY,WHITE,SIGNAL,CLOTH,BIND,
                   mix,sp,interpolate,target,bolt)


VEST = [
    (1076,155,111,0,1),(1082,164,116,0,1),(1096,165,117,0,1),(1102,161,114,0,1),
    (1121,159,115,0,1),(1136,157,113,0,1),(1159,157,114,0,0),(1193,163,116,0,0),
    (1235,170,119,0,-1),(1290,181,125,0,-2),(1343,194,132,0,-3),(1386,198,134,0,-4),
    (1416,193,131,0,-2),(1442,181,122,0,1),(1463,175,111,0,2),(1482,174,94,0,3),
    (1499,171,79,0,4),(1510,166,66,0,4),(1522,152,52,0,4),(1532,122,39,0,4),
    (1536,81,35,0,4),
]
POWER = .84


def _spine(p):
    z=p.z
    if z<1110: return mix('Pelvis','Spine',(z-995)/115)
    if z<1250: return mix('Spine','Spine2',(z-1110)/140)
    return mix('Spine2','Chest',(z-1250)/100)


def _chest(x,z,lift=0,front=-1):
    a,b,h,k = interpolate(VEST,z)
    y = b*max(0,1-abs(x/a)**(2/POWER))**(POWER*.5)
    return Vector((x,k+front*(y+lift),z))


def _around(rows,z,power=POWER,offset=0):
    a,b,h,k = interpolate(rows,z)
    return [Vector((h+(a+offset)*sp(cos(i*pi/24),power),k+(b+offset)*sp(sin(i*pi/24),power),z)) for i in range(48)]


def _ribbon(m,mat,centres,width,thickness):
    rings = []
    for i,c in enumerate(centres):
        d = (centres[min(i+1,len(centres)-1)]-centres[max(i-1,0)]).normalized()
        n = X.cross(d).normalized()
        u = d.cross(n)
        rings.append([c+u*x-n*y for x,y in [(-width/2,-thickness/2),(width/2,-thickness/2),(width/2,thickness/2),(-width/2,thickness/2)]])
    m.loft(rings,mat,False)


def _vest(body,m,web):
    body.bind = m.bind = web.bind = _spine
    body.profile(RUBBER,(0,0,0),Z,[(971,146,97),(1020,150,108),(1092,147,102),(1150,144,104),
            (1240,155,108),(1350,179,115),(1410,179,111),(1466,175,91),(1498,159,68),(1518,89,44)],32,.83)
    m.profile(CLOTH,(0,0,0),Z,VEST,48,POWER)
    for z,col,r in [(1084,RUBBER,4),(1095,BIND,1.3),(1100,RUBBER,2.1),(1226,INK,1.9),(1231,BIND,1.1)]:
        m.pipe(col,_around(VEST,z),r,closed=True)
    m.profile(RUBBER,(0,0,0),Z,[(1490,92,81),(1513,93,76),(1530,86,71),(1540,76,66),(1543,71,62)],36)
    m.pipe(BIND,_around([(1539,78,67,0,0)],1539),2.3,closed=True)
    for s in (-1,1):
        # Set-in side gusset, with a bound armhole rising to the shoulder.
        for front in (1,-1):
            m.pipe(INK,[_chest(s*x,z,1,front) for z,x in [(1100,139),(1159,139),(1193,142),(1235,146),(1290,154),(1343,164),(1386,168),(1416,164),(1442,158),(1463,154),(1482,155),(1499,154),(1510,149),(1522,144)]],2.65)
            m.pipe(BIND,[_chest(s*x,z,1.6,front) for x,z in [(6,1436),(44,1438),(81,1446),(116,1457),(150,1476)]],2)
        for x in (4,9):
            m.pipe(RUBBER if x==4 else BIND,[_chest(s*x,z,1) for z,*_ in VEST if z<1511],3 if x==4 else 1.1)
    for z in range(1106,1500,8):
        m.box(INK,_chest(0,z,2.1),-Y,X,6,4,2,1,0)
    m.box(ALLOY,_chest(0,1478,5),-Y,X,12,17,7,3)
    m.box(RUBBER,_chest(0,1458,16),-Y,X,10,31,5,3)
    m.box(SIGNAL,_chest(0,1449,19),-Y,X,10,11,3,2)
    # Chest badge and removable stencil tab; wrap ink to the actual section.
    target(m,_chest(-49,1382,3),Vector((-.13,-1,0)),28)
    m.box(RUBBER,_chest(52,1386,3),(-.0+ .14,-1,0),X,71,36,6,5)
    m.decal(WHITE,_chest(52,1388,7),(.14,-1,0),X,'GAUGE',11)
    m.decal(SIGNAL,_chest(52,1376,7),(.14,-1,0),X,'S E R I E S   /   1 1',4)
    for s in (-1,1):
        # Shoulder tapes carry a channel of reflective thread and a sliding cam.
        rows = [(1131,112),(1160,111),(1193,112),(1235,114),(1290,117),(1343,122),
                (1386,125),(1416,126),(1442,125),(1463,124),(1482,121),(1499,119),(1510,117),(1522,115)]
        def path(lift):
            return ([_chest(s*x,z,lift) for z,x in rows] +
                    [Vector((114*s,y,z+lift)) for y,z in ((-24,1529),(-10,1534),(4,1535),(18,1534),(32,1529))] +
                    [_chest(s*x,z,lift,1) for z,x in reversed(rows)])
        _ribbon(web,RUBBER,path(8),38,8)
        for dx in [-16,16]:
            web.pipe(INK,[p+X*dx for p in path(12)],1.5)
            for z in range(1178,1440,12):
                if 1210<z<1295: continue
                def stitch(t):
                    x = interpolate(rows,t)[0]*s
                    return _chest(x,t,12.25)+X*dx*.76
                web.pipe(BIND,[stitch(z),stitch(z+5.5)],.53,4)
        for z in (1314,1321):
            n = Vector((s*.44,-1,0)).normalized()
            web.box(BIND,_chest(s*119,z,15),n,X,34,4,2,1,0)
        n = Vector((s*.48,-1,0)).normalized()
        p = _chest(s*115,1250,15)
        web.box(INK,p,n,X,54,67,15,7,2.7)
        web.box(RUBBER,p+n*8,n,X,40,49,6,3)
        web.box(ALLOY,p+n*11,n,X,44,12,5,3)
        web.box(SIGNAL,p+n*13,n,X,18,8,4,2)
        # Waist belt runs through the ends of the vertical tapes.
        web.box(RUBBER,_chest(112*s,1149,13),n,X,49,48,13,5)
    web.profile(RUBBER,(0,0,0),Z,[(1126,161,121),(1129,165,123),(1164,165,123),(1167,162,120)],48,POWER)
    for z in (1131,1162): web.pipe(INK,_around([(z,165,123,0,0)],z),1.5,closed=True)
    web.box(INK,(0,-126,1146),-Y,X,77,51,15,7,3)
    web.box(ALLOY,(0,-134,1146),-Y,X,54,34,4,5)
    web.box(RUBBER,(0,-137,1146),-Y,X,48,28,5,4)
    web.box(SIGNAL,(0,-140,1146),-Y,X,24,17,4,4)
    # Back number, bound contrast bars and inventory mark.
    for s in (-1,1):
        m.loft([[_chest(x+s*24,z,2.4,1) for x in (11,-11)]
                for z in (1314,1343,1386,1391,1405)],WHITE,False,False,False)
        m.loft([[_chest(x+s*24,z,2.4,1) for x in (27,11)]
                for z in (1391,1405)],WHITE,False,False,False)
    m.decal(WHITE,(0,0,1292),Y,-X,'G A U G E   /   1 1',11,lambda p: _chest(p.x,p.z,1.8,1))
    for s in (-1,1):
        m.pipe(SIGNAL,[_chest(x*s,1429,1,1) for x in range(8,99,10)],3)


def _shorts(m):
    m.bind = _spine
    m.profile(CLOTH,(0,0,0),Z,[(874,52,54),(888,66,79),(904,91,96),(937,143,112),(974,169,117),(998,176,119),(1055,165,114),(1099,155,111)],40,.85)
    for x in (-5,5):
        m.pipe(INK,[Vector((x,-y,z)) for z,y in ((911,100),(937,113),(974,118),(998,120),(1025,118))],1.7)
    m.profile(INK,(0,0,0),Z,[(1021,179,121),(1024,180,123),(1066,170,119),(1069,166,114)],40,.84)
    m.box(RUBBER,(0,-124,1047),-Y,X,62,47,10,6)
    m.box(INK,(0,-130,1047),-Y,X,55,40,9,5)
    m.box(ALLOY,(0,-135,1047),-Y,X,36,6,3,2)
    for s,side in [(1,'.L'),(-1,'.R')]:
        for x,y in [(61,-121),(137,-91),(159,62)]:
            m.box(RUBBER,(x*s,y,1047),(s*x*.6,y,0),X,21,52,12,3)
        def thigh(p):
            t = (988-p.z)/146
            if t<1: return mix('Pelvis','Thigh'+side,t)
            return mix('Thigh'+side,'ThighTwist'+side,((940-p.z)/420-.31)*3.2)
        m.bind = thigh
        rows = [
            (665,74,79,105*s,0),(668,79,84,105*s,0),(692,81,86,105*s,0),
            (695,79,84,105*s,0),(709,81,86,105*s,2),(730,80,89,105*s,1),
            (771,87,94,104*s,1),(808,88,102,104*s,1),(853,94,109,102*s,1),
            (887,99,113,99*s,0),(928,102,117,94*s,0),(960,99,116,91*s,0),
            (991,95,113,88*s,0),(1028,87,104,83*s,0)]
        def drape(p):
            # Bias folds bend diagonally around the cuff and out from the crotch.
            q = p.z + s*(p.x-105*s)*.32 + p.y*.19
            k = 4*exp(-((q-714)/12)**2) - 3*exp(-((q-725)/9)**2) + 4*exp(-((q-896)/12)**2)
            return p + Vector((p.x-103*s,p.y,0)).normalized()*k
        levels = sorted({r[0] for r in rows}|set(range(700,967,10)))
        m.profile(CLOTH,(0,0,0),Z,[(z,*interpolate(rows,z)) for z in levels],32,.86,warp=drape)
        for z,mat,r in [(670,RUBBER,2.3),(685,BIND,1.1),(692,RUBBER,2)]:
            m.pipe(mat,[drape(p) for p in _around(rows,z,.86)],r,closed=True)
        for angle in (-.46,.46):
            line = []
            for z in levels:
                a,b,h,k = interpolate(rows,z)
                line.append(drape(Vector((h+s*a*cos(angle),k+b*sin(angle),z))))
            m.pipe(INK,line,2)
        # Gusseted thigh cargo pocket, angled lid, pull and snap hardware.
        n = Vector((s,-.30,-.10)).normalized()
        p = Vector((191*s,-28,834))
        m.box(INK,p,n,Y,124,145,32,14,5)
        m.box(CLOTH,p+n*14,n,Y,119,135,17,11,5)
        m.box(RUBBER,p+n*22+Z*45,n,Y,124,55,12,8,4)
        m.box(BIND,p+n*29+Z*37,n,Y,100,4,2,1,0)
        m.box(SIGNAL,p+n*31+Z*25,n,Y,19,40,5,4)
        bolt(m,p+n*34+Z*22,n,4)
        target(m,p+n*24-Z*25,n,20,s*Y)
        m.bind = _spine


def garments(body,vest,web,shorts):
    _vest(body,vest,web)
    _shorts(shorts)
