"""Cast face and removable rear skull, on an isolating accordion neck."""
from math import sin, cos, exp, sqrt, tau, pi
from mathutils import Vector
from shell import X,Y,Z, GOLD, LIP, RUBBER, INK, ALLOY, WHITE, interpolate, bolt, target

# Section data: level, breadth radius, frontal and occipital contours
SKULL = [
    (1600,12,-86,-48), (1602,24,-95,-28), (1607,36,-103,-7),
    (1614,47,-107,11), (1623,55,-108,28), (1634,61,-107,42),
    (1648,66,-108,58), (1660,69,-107,71), (1671,71,-106,79),
    (1690,76,-105,89), (1705,78,-104,94), (1722,79,-105,96),
    (1740,80,-107,95), (1757,82,-106,92), (1774,82,-103,87),
    (1789,80,-99,81), (1802,76,-93,74), (1815,70,-85,66),
    (1826,61,-76,57), (1835,50,-65,46), (1842,37,-50,33),
    (1846,25,-36,21), (1848,13,-21,8), (1849,4,-10,-2),
]


def _relief(x,z):
    x = abs(x)
    def g(cx,cz,rx,rz):
        return exp(-((x-cx)/rx)**2-((z-cz)/rz)**2)
    # Supraorbital arch, socket, closed moulded eyelid, zygoma, cheek hollow.
    return (7*g(29,1740-0.007*(x-26)**2,26,9) - 12*g(32,1720,22,14)
            + 5.5*g(32,1718,15,7) + 6*g(43,1697,22,14) - 4*g(49,1666,17,18)
            + 14*g(0,1706,11,30) + 19*g(0,1684,11,11) + 9*g(12,1681,6,6)
            - 3*g(0,1672,13,4) - 1.8*g(0,1665,3,6)
            + 3.5*g(8,1656,13,4) + 4*g(0,1647,18,4) - 2*g(0,1640,16,5)
            + 5*g(0,1621,21,11) - 2*g(22,1651,4,5))


def _surface(t,z):
    width,front,back = interpolate(SKULL,z)
    x = width*sin(t)
    c = cos(t)
    y = (front+back)*.5
    if c>0:
        y -= (back-front)*.5*c**(.98-.29*exp(-((z-1690)/95)**4))
        y -= c*_relief(x,z)
    else:
        y -= (back-front)*.5*c
    return Vector((x,y,z))


def _face(x,z):
    from math import asin
    return _surface(asin(x/interpolate(SKULL,z)[0]),z)


def sculpt(m):
    m.bind = 'Neck'
    m.profile(RUBBER,(0,0,1513),Z,[(0,57),(21,54),(53,44),(87,47),(112,50),(145,52)],32)
    for i in range(6):
        z = 1542 + i*11
        r = 51+abs(i-2)*1.3
        m.profile(INK,(0,-3,z),Z,[(0,r-4),(2,r),(6,r),(9,r-4)],32)
    m.profile(ALLOY,(0,-3,1604),Z,[(0,52),(1,54),(5,54),(7,53)],32)
    m.bind = 'Head'
    m.profile(RUBBER,(0,-3,1611),Z,[(0,53),(5,56),(27,55),(45,47)],32)
    levels = sorted({row[0] for row in SKULL} | set(range(1604,1750,3)) | set(range(1750,1846,6)))
    # Concentrate angular samples in the mask. Pole and chin closed independently.
    angles = [i*pi/66 for i in range(-33,34)] + [pi*.5+i*pi/32 for i in range(1,32)]
    m.loft([[_surface(t,z) for t in angles] for z in levels],GOLD)
    for s in (-1,1):
        # Parting line wraps the cranium just aft of the acoustic couplers.
        points = [_surface(s*1.72,z) for z in levels if z>=1660]
        points.extend((Vector((s*5,-3,1849)),Vector((0,-3,1849))))
        m.pipe(LIP,points,1.12)
        axis = X*s
        mount = Vector((81*s,-9,1714))
        m.disc(LIP,mount-axis*10,axis,35,11,2,40)
        m.disc(INK,mount-axis,axis,32.5,4,1,40)
        target(m,mount+axis*4,axis,26,Y*s)
        for z in (1677,1751):
            bolt(m,(s*(78 if z>1700 else 73),-9,z),axis,3.8)
        # Warm fine incisions rather than painted-in eyes.
        m.pipe(LIP,[_face(s*x,1718+.006*(x-33)**2) for x in range(17,50,2)],1.05)
        m.pipe(LIP,[_face(s*x,1677+.06*(x-10)**2) for x in range(6,15)],1.05)
    m.pipe(LIP,[_face(x,1651+.002*x*x+1.25*exp(-(x/5)**2)) for x in range(-21,22,2)],.96)
    # Registration tick and die number above brow.
    m.pipe(LIP,[_face(0,z) for z in range(1762,1782,2)],.94)
    m.decal(INK,(0,-103,1791),-Y,X,'11',10,lambda p: _face(p.x,p.z)-Y*.65)
    target(m,(0,96,1719),Y,21)
    m.decal(INK,(0,94,1757),Y,-X,'G / 11',8,lambda p: _surface(pi-p.x/82,p.z)+Y*.8)
