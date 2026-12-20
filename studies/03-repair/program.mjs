import {rigs} from '../01-sharing/study.mjs';
import {defaults as load} from '../02-load/study.mjs';

export const defaults = Object.freeze({...load, strength:.8, rig:2, budget:.06, step:.0025,
  payload:0, offset:.24, events:Object.freeze([]),
  bodies:Object.freeze(rigs.map(r => Object.freeze({...r}))) });

function fields(record, schema) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) throw new TypeError('Nesne bekleniyor.');
  for (const key of Object.keys(record)) {
    if (!Object.hasOwn(schema,key)) throw new RangeError(`Bilinmeyen alan: ${key}`);
  }
}
function range(name, value, min, max, integer = false) {
  if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
    throw new RangeError(`${name}: ${min}–${max} aralığında ${integer ? 'tam sayı' : 'sayı'} bekleniyor.`);
  }
}
const bounds = {
  stride:[.25,.85], rise:[0,.36], mass:[40,120], push:[-400,400], mu:[0,1.2],
  strength:[.1,3], sole:[0,.36], ankleRange:[0,90], budget:[0,.12], payload:[0,40], offset:[-.4,.4],
};

// Keep already archived static programs byte-stable when the opt-in is absent.
const schema = {...defaults,objective:'motion'};

// Programs are declarative data. No eval, imports or last-writer-wins patches.
export function resolve(settings) {
  fields(settings,schema);
  if (Object.hasOwn(settings,'objective') && !['motion','carriage'].includes(settings.objective)) {
    throw new RangeError('objective: motion veya carriage bekleniyor.');
  }
  const o = {...defaults,...settings};
  for (const [k,b] of Object.entries(bounds)) range(k,o[k],...b);
  range('rig',o.rig,0,2,true);
  if (!['independent','adapted'].includes(o.mode)) throw new RangeError('mode: adapted veya independent bekleniyor.');
  if (![.00125,.0025,.005].includes(o.step)) throw new RangeError('step: 0.00125, 0.0025 veya 0.005 olmalı.');
  if (!Array.isArray(o.bodies) || o.bodies.length !== 3) throw new RangeError('Üç iskelet gerekli.');
  o.bodies = o.bodies.map((body,i) => {
    fields(body,rigs[i]);
    const r = {...rigs[i],...body};
    for (const k of ['name','rate','kneeMin']) {
      if (r[k] !== rigs[i][k]) throw new RangeError(`bodies[${i}].${k} sabit.`);
    }
    range('thigh',r.thigh,.25,.7); range('shin',r.shin,.25,.7); range('kneeMax',r.kneeMax,40,150);
    return r;
  });
  if (!Array.isArray(o.events) || o.events.length > 128) throw new RangeError('En fazla 128 yük aralığı girin.');
  o.events = o.events.map(event => {
    fields(event,{from:0,to:0,push:0,payload:0});
    const e = {push:0,payload:0,...event};
    range('from',e.from,0,120,true); range('to',e.to,e.from,120,true);
    range('push',e.push,-800,800); range('payload',e.payload,-40,40);
    return e;
  });
  return o;
}

export function schedule(o, frames) {
  if (!o.events.length) return new Array(frames).fill(o);
  return Array.from({length:frames}, (_,t) => {
    let {push,payload} = o;
    for (const e of o.events) if (t >= e.from && t <= e.to) {
      push += e.push;
      payload += e.payload;
    }
    range(`Kare ${t} · push`,push,...bounds.push);
    range(`Kare ${t} · payload`,payload,...bounds.payload);
    return {...o,push,payload};
  });
}
