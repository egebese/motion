//! Plan a smooth body correction and transport joint edits through swing.
//! All windows are centred or use both edges of a gap. No playback state.
use super::{Goal, Limb, Options, ROW, V, store};

// Transporting segment directions is only meaningful on rigid limbs. Keep
// position-space blending for stretching links, marker data with changing
// lengths, heel transfers, prescribed sole heights and simultaneous hand pins.
pub(super) fn eligible(data: &[f64], limbs: &[Limb], opt: Options) -> bool {
    if opt.chains < 2 || opt.mode != 1 || opt.blend == 0 {
        return false;
    }
    let mut support = false;
    for (i, p) in data.as_chunks::<ROW>().0.iter().enumerate() {
        let c = i % opt.chains;
        if p[12] != 0. {
            // A metre-space transform round-trip through f32 can move an
            // unchanged marker by a fraction of a micron.
            if c >= 2
                || (p[10] - p[16]).abs() > 1e-6
                || (9..12).any(|j| (p[j] - p[j + 4]).abs() > 1e-6)
            {
                return false;
            }
            support = true;
        }
        if c < 2 {
            let (a, b) = (limbs[c], limbs[i]);
            if (a.upper - b.upper).abs() > a.upper * 0.001
                || (a.lower - b.lower).abs() > a.lower * 0.001
            {
                return false;
            }
        }
    }
    support
}

fn ease(t: f64) -> f64 {
    t * t * (3. - 2. * t)
}

// For a small path change prefer a filtered common translation: rotating
// a shin instead can disturb vertices shared by the shin and the boot.
// Fade this preference out before the request exhausts the root budget.
fn common(roots: &mut [V], goals: &[Goal], opt: Options) {
    let n = roots.len();
    let feet = &goals[..2 * n];
    let peak = feet
        .iter()
        .map(|g| g.shift.dot(g.shift))
        .fold(0., f64::max)
        .sqrt();
    if peak == 0. || peak >= opt.max_root {
        return;
    }
    let fraction = ease((2. - 2. * peak / opt.max_root).min(1.));
    let radius = opt.blend.min(if opt.looped { (n / 2).max(1) } else { n });
    for (i, p) in roots.iter_mut().enumerate() {
        let start = if opt.looped {
            1
        } else {
            1.max(radius.saturating_sub(i))
        };
        let end = if opt.looped {
            radius * 2
        } else {
            (radius * 2).min(n - i + radius)
        };
        let mut weight = 0.;
        for k in start..end {
            let j = (i + k + n - radius) % n;
            let (a, b) = (feet[j], feet[n + j]);
            let w = ease(1. - k.abs_diff(radius) as f64 / radius as f64);
            *p = *p + (a.shift + b.shift) * (w / (a.weight + b.weight).max(1.));
            weight += w;
        }
        *p = *p * (fraction / weight);
    }
}

// Ask the body to supply missing reach, leaving a little bend before
// straightening. Spread each projection with a compact C1 kernel.
// Alternating sweeps allow the other foot to respond.
pub(super) fn anticipate(
    roots: &mut [V],
    goals: &[Goal],
    limbs: &[Limb],
    opt: Options,
    preserve: bool,
) {
    if opt.max_root == 0. {
        return;
    }
    if preserve {
        common(roots, goals, opt);
    }
    let n = roots.len();
    let radius = (opt.blend * 3).min(if opt.looped { (n / 2).max(1) } else { n });
    for pass in 0..4 {
        let mut changed = false;
        for t in 0..n {
            let i = if pass % 2 == 0 { t } else { n - 1 - t };
            for c in 0..2 {
                let g = goals[c * n + i];
                if g.weight == 0. {
                    continue;
                }
                let limb = limbs[i * opt.chains + c];
                let r = roots[i];
                let v = limb.c - limb.a + (g.shift - r);
                let pull = if preserve {
                    (g.shift - r).length()
                } else {
                    g.shift.length()
                };
                let cushion = (limb.reach() * 0.018).min(pull * 0.24);
                let next = r + (v - v.cap(limb.reach() - cushion));
                let next = g.shift - (g.shift - next).cap(opt.max_limb);
                let delta = next.cap(opt.max_root) - r;
                if delta.dot(delta) < 1e-14 {
                    continue;
                }
                changed = true;
                let left = if opt.looped {
                    radius - 1
                } else {
                    i.min(radius - 1)
                };
                let right = if opt.looped {
                    radius - 1
                } else {
                    (n - i - 1).min(radius - 1)
                };
                for j in i + n - left..=i + n + right {
                    let t = 1. - j.abs_diff(n + i) as f64 / radius as f64;
                    let p = &mut roots[j % n];
                    *p = (*p + delta * ease(t)).cap(opt.max_root);
                }
            }
        }
        if !changed {
            break;
        }
    }
}

// When the origin is out of room a hard reach clamp produces a square-root
// kink in knee height. Round just this limit; keep the original target in
// the report so an elastic miss is not mistaken for a successful lock.
pub(super) fn soft_limit(leg: Limb, root: V, edit: V, opt: Options) -> V {
    if opt.max_root == 0. {
        return edit;
    }
    let load = (root.length() / opt.max_root - 0.8) * 5.;
    if load <= 0. {
        return edit;
    }
    let width = (0.04 * leg.reach()).min(edit.length() * 0.25) * ease(load.min(1.));
    let v = leg.c - leg.a + edit;
    let x = v.length() - leg.reach();
    if x.abs() >= width {
        return edit;
    }
    let relief = 0.25 * (x + width).powi(2) / width;
    (edit - v * (relief / (leg.reach() + x))).cap(opt.max_limb)
}

// Near full extension the pole may point backwards for just a few samples.
// A triangular window of up to 23 poses guides the *additional* bend.
pub(super) fn guide(limbs: &[Limb], opt: Options, n: usize, i: usize, c: usize) -> V {
    let radius = (3 * opt.blend).min(if opt.looped { n / 2 } else { n }) as isize;
    let taps = radius.min(12);
    let mut pole = V::ZERO;
    for k in 1 - taps..taps {
        let j = i as isize + k * radius / taps;
        if !opt.looped && (j < 0 || j >= n as isize) {
            continue;
        }
        let leg = limbs[j.rem_euclid(n as isize) as usize * opt.chains + c];
        pole = pole + leg.pole() * (taps - k.abs()) as f64;
    }
    pole
}

#[derive(Default, Clone, Copy)]
struct Bend {
    upper: V,
    lower: V,
}

impl Bend {
    fn read(leg: Limb, p: &[f64]) -> Self {
        let knee = V::from(&p[20..]);
        Self {
            upper: (knee - leg.b - V::from(&p[17..])) * (1. / leg.upper),
            lower: (V::from(&p[23..]) - knee - (leg.c - leg.b)) * (1. / leg.lower),
        }
    }

    // Decay a bounded one-sided tangent into the swing, not a held pose.
    fn extend(self, inside: Self, distance: usize, rise: usize, span: usize) -> Self {
        if rise == 0 || distance >= span {
            return self;
        }
        let tangent = distance as f64 / rise as f64 * (1. - distance as f64 / span as f64).powi(2);
        let add = |edge: V, prior: V| edge + ((edge - prior) * tangent).cap(0.20);
        Self {
            upper: add(self.upper, inside.upper),
            lower: add(self.lower, inside.lower),
        }
    }

    fn displacement(self, leg: Limb, root: V, w: f64) -> V {
        let turn = |original: V, delta: V, length: f64| {
            (original + delta * length).unit(original * (1. / length)) * length
        };
        let thigh = turn(leg.b - leg.a, self.upper, leg.upper);
        let shin = turn(leg.c - leg.b, self.lower, leg.lower);
        let mut edit = thigh + shin - (leg.c - leg.a);
        // Recover some lost swing clearance without a hard switch at the
        // original boot height or a sharp bend at full extension.
        let slack = (leg.reach() - (thigh + shin).length()).max(0.);
        let drop = (-root.1 - edit.1).max(0.);
        edit.1 += w * drop * slack / (slack + drop + 1e-10);
        edit
    }
}

// A world-space fade can straighten a lifted leg to the reach limit. Blend
// corrections to both segment directions instead. Sample only the edges of
// each supported run; neither the planted frames nor the mask are rewritten.
pub(super) fn bridge(data: &mut [f64], limbs: &[Limb], opt: Options, n: usize) {
    let span = opt.blend * 3;
    for c in 0..2 {
        let at = |f: usize| (f * opt.chains + c) * ROW;
        let Some(first) = (0..n).find(|&f| data[at(f) + 12] != 0.) else {
            continue;
        };
        let start = if opt.looped { first } else { 0 };
        let mut f = start;
        while f < start + n {
            if data[at(f % n) + 12] != 0. {
                f += 1;
                continue;
            }
            let edge = f;
            while f < start + n && data[at(f % n) + 12] == 0. {
                f += 1;
            }
            let left = edge > 0;
            let right = f < n || opt.looped;
            // A cropped opening is not a short swing. Do not force the
            // entire edit into the few remaining frames before touchdown.
            let len = if left && right {
                span.min(f + 1 - edge)
            } else {
                span
            };
            let near = |boundary: usize, dir: isize| {
                let mut k = 0;
                let mut inner = boundary;
                while k < opt.blend.div_ceil(4).min(n - 1) {
                    let j = inner as isize + dir;
                    if !opt.looped && (j < 0 || j >= n as isize) {
                        break;
                    }
                    let next = j.rem_euclid(n as isize) as usize;
                    if data[at(next) + 12] == 0. {
                        break;
                    }
                    inner = next;
                    k += 1;
                }
                let read = |i: usize| Bend::read(limbs[i * opt.chains + c], &data[at(i)..]);
                (read(boundary), read(inner), k)
            };
            let (before, prev, kl) = if left {
                near((edge - 1) % n, -1)
            } else {
                Default::default()
            };
            let (after, next, kr) = if right {
                near(f % n, 1)
            } else {
                Default::default()
            };
            let tangent = len.min(opt.blend);
            let fade = |d: usize| {
                if d < len {
                    ease(1. - d as f64 / len as f64)
                } else {
                    0.
                }
            };
            for j in edge..f {
                let (d, e) = (j + 1 - edge, f - j);
                let a = if left { fade(d) } else { 0. };
                let b = if right { fade(e) } else { 0. };
                let w = (a + b).min(1.);
                if w == 0. {
                    continue;
                }
                let l = before.extend(prev, d, kl, tangent);
                let r = after.extend(next, e, kr, tangent);
                let mix = |x: V, y: V| (x * a + y * b) * (1. / (a + b).max(1.));
                let bend = Bend {
                    upper: mix(l.upper, r.upper),
                    lower: mix(l.lower, r.lower),
                };
                let i = j % n;
                let pole = guide(limbs, opt, n, i, c);
                let mut apply = |t: usize| {
                    let leg = limbs[t * opt.chains + c];
                    let p = &mut data[at(t)..][..ROW];
                    let root = V::from(&p[17..]);
                    let edit = bend.displacement(leg, root, w);
                    let pose = leg.guided(root, edit.cap(opt.max_limb), pole);
                    store(p, leg, root, edit, w, pose);
                };
                apply(i);
                if opt.looped && i == 0 {
                    apply(n);
                }
            }
        }
    }
}
