"""Split outsole with an ankle counter and a toe box articulated at the ball."""
from mathutils import Vector
from shell import X,Y,Z,INK,RUBBER,CLOTH,WHITE,ALLOY,BIND,SIGNAL,mix,interpolate

# Forward distance, half-width, sole rocker, upper line.
LAST = [(-85,27,11,53),(-82,39,7,92),(-73,50,2,127),(-62,54,0,151),
        (-51,55,0,164),(-31,56,0,171),(0,56,0,174),(28,55,0,168),
        (48,54,0,151),(61,54,0,135),(74,55,0,119),(88,57,0,104),
        (102,59,0,90),(122,63,0,82),(139,65,0,76),(145,66,0,75),
        (155,66,0,74),(172,65,0,73),(191,63,0,71),(202,59,1,69),
        (215,50,4,67),(224,37,7,63),(229,18,9,57),(230,6,9,54)]


def boots(m):
    for s,side in [(1,'.L'),(-1,'.R')]:
        o = X*(105*s)
        toe,foot = 'Toe'+side,'Foot'+side
        def weight(p):
            return mix(foot,toe,(-p.y-127)/23)
        m.bind = weight
        def section(d,a,lo,hi):
            return d,a,(hi-lo)/2,0,(hi+lo)/2
        for mat,base,top,trim in [(RUBBER,7,21,0),(BIND,19,25,1),(INK,23,34,2)]:
            m.profile(mat,o,-Y,[section(d,w-trim,z+base,z+top) for d,w,z,h in LAST],20,.42)
        # Individual tread bars; the two contact boundaries are actual vertices.
        for start,end in [(-72,-55),(-50,-32),(-27,-9),(-5,12),(17,32),(49,65),(70,86),
                          (90,105),(110,125),(130,145),(145,158),(163,178),(182,193),(198,210),(215,224)]:
            m.bind = toe if start>=145 else foot
            rows = []
            for d,trim in [(start,2),(start+2,0),(end-2,0),(end,2)]:
                w,z,h = interpolate(LAST,d)
                z = 0 if -72<=d<=193 else z
                rows.append(section(d,w-4-trim,z,z+11))
            m.profile(RUBBER,o,-Y,rows,12,.46)
        m.bind = weight
        m.profile(CLOTH,o,-Y,[section(d,w-5,z+26,h) for d,w,z,h in LAST],24,.73)
        # Counter and toe reinforcement.
        m.profile(RUBBER,o,-Y,[section(d,w-2,z+24,h-12) for d,w,z,h in LAST[:6]]+
                  [section(-14,53,24,106),section(14,53,23,77),section(36,51,24,48)],20,.6)
        m.profile(INK,o,-Y,[section(d,w-2,z+24,h+2) for d,w,z,h in LAST if d>=155],24,.65)
        for d in (135,143,151):
            w,z,h = interpolate(LAST,d)
            m.profile(RUBBER,o,-Y,[section(d-2,w-3,26,h),section(d,w-2,26,h+1),section(d+2,w-3,26,h)],20,.66)
        m.bind = foot
        m.profile(RUBBER,o,Z,[(134,52,61),(153,57,64),(169,55,61),(177,51,56),(180,43,50)],24,.84)
        m.profile(INK,o,Z,[(150,55,65),(152,59,66),(162,59,66),(165,56,64)],24,.84)
        m.box(SIGNAL,o+Y*66+Z*152,Y,X,20,60,8,4,2)
        # Vamp ladder, sockets and interlaced cords.
        def lace(d,dx):
            w,z,h = interpolate(LAST,d)
            return o-Y*d+X*dx+Z*(h+2-abs(dx)*.24)
        m.pipe(RUBBER,[lace(d,0)-Z*17 for d in range(50,127,7)],21,12)
        for d in (64,78,92,106,120):
            for k in (-1,1):
                p = lace(d,k*33)
                n = Vector((k*.46,-.55,.65)).normalized()
                m.disc(INK,p-n*8,n,8,10,1,12)
                m.disc(ALLOY,p+n,n,5,2,.75,12)
                m.disc(RUBBER,p+n*3,n,3,.5,n=10)
                if d!=120:
                    m.pipe(RUBBER,[p+n*3, lace(d+4,17*k)+Z*6, lace(d+7,0)+Z*(7+k*2),
                                   lace(d+10,-17*k)+Z*6, lace(d+14,-33*k)+n*2],2.65)
        for k in (-1,1):
            a = k*X
            m.pipe(INK,[o+a*(w-5)-Y*d+Z*(h*.62) for d,w,z,h in LAST if 0<=d<=122],3)
            for d in (12,30,48):
                m.pipe(BIND,[o+a*49-Y*d+Z*38,o+a*51-Y*(d+15)+Z*64,o+a*47-Y*(d+24)+Z*80],3.7)
        m.box(INK,o+X*s*53+Z*117,X*s,Y,48,30,8,7,2)
        m.decal(WHITE,o+X*s*57.5+Z*117,X*s,Y*s,'11',15)
