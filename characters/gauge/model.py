"""Assemble skinned layers without retaining construction objects or modifiers."""
from shell import Shell, palette
from head import sculpt
from limbs import limbs
from garments import garments
from boots import boots


def create(rig,hand_frame):
    mats = palette()
    layers = [Shell(n) for n in ('Gauge / body','Field vest','Webbing','Work shorts','Safety boots')]
    body,vest,web,shorts,shoes = layers
    sculpt(body)
    limbs(body,rig,hand_frame)
    garments(body,vest,web,shorts)
    boots(shoes)
    tris = draws = 0
    for layer in layers:
        t,d = layer.attach(rig,mats)
        tris += t
        draws += d
    print(f'GAUGE 11: {tris} triangles; {draws} material batches; {len(rig.data.bones)} bones')
