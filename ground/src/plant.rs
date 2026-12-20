//! Register support runs, carry the material point through rollovers, then
//! separate shared travel from residual edits on articulated limbs.
#![forbid(unsafe_code)]
use crate::geometry::{Limb, V};
use crate::{Error, Options, ROW};

mod flow;

#[derive(Default, Clone, Copy)]
struct Goal {
    shift: V,
    weight: f64,
}

// Positions are displacement differences, not absolute carrier targets.
// Sampling on the unwrapped timeline keeps a seam-spanning plant continuous.
#[derive(Clone, Copy)]
enum Change<'a> {
    Uniform(V),
    Estimate(&'a crate::walk::Drift),
    Path {
        rows: &'a [f64],
        width: usize,
        period: usize,
    },
}

impl Change<'_> {
    fn between(self, a: usize, b: usize) -> V {
        match self {
            Self::Uniform(step) => step * (b - a) as f64,
            Self::Estimate(profile) => profile.between(a, b),
            Self::Path {
                rows,
                width,
                period,
            } => {
                let read = |f: usize| V(rows[f * width + 18], 0., rows[f * width + 19]);
                let d = read(b % period) - read(a % period);
                if a < period && b >= period {
                    d + (read(period) - read(0))
                } else {
                    d
                }
            }
        }
    }
}

// Carry the same path change through strike and release, then re-centre
// during swing. At a short gap interpolate both unwrapped edits.
fn swing(out: &mut [Goal], change: Change<'_>, hz: f64, blend: usize, looped: bool) {
    // Cut a periodic track at a supported sample, not in the middle of
    // swing. The last gap then interpolates into the first support.
    let first = if looped {
        let Some(i) = out.iter().position(|g| g.weight > 0.) else {
            return;
        };
        out.rotate_left(i);
        i
    } else {
        0
    };
    let edge = (0.05 * hz).round() as usize;
    let fade_len = blend.max((0.12 * hz).round() as usize);
    let mut end = 0;
    while end < out.len() {
        if out[end].weight > 0. {
            end += 1;
            continue;
        }
        let start = end;
        while end < out.len() && out[end].weight == 0. {
            end += 1;
        }
        let left = start.checked_sub(1).map(|i| out[i].shift);
        let right = out
            .get(end)
            .or_else(|| looped.then(|| &out[0]))
            .map(|g| g.shift);
        let len = end - start + 1;
        // Load can precede a low forefoot while the heel is landing. Follow
        // the next edit through the last quarter of swing (up to 100 ms).
        // Do not relabel those samples as support or shorten the fade.
        // At a cropped opening we have no preceding lift-off from which
        // to measure swing length. Do not treat it as a short swing.
        let max_lead = (0.1 * hz).round() as usize;
        let lead = if left.is_none() {
            max_lead
        } else {
            edge.max((len / 4).min(max_lead))
        };
        for (index, goal) in out[start..end].iter_mut().enumerate() {
            let a = index + 1;
            let b = len - a;
            let smooth = |u: f64| {
                let t = u.clamp(0., 1.);
                t * t * (3. - 2. * t)
            };
            let fade = |d: usize, pad: usize| {
                smooth(((pad + fade_len) as f64 - d as f64) / fade_len as f64)
            };
            let t = first + start + index;
            let before = left.map(|v| v - change.between(t - a, t));
            let after = right.map(|v| v + change.between(t, t + b));
            let shift = match (before, after) {
                (Some(l), Some(r)) if len <= edge + lead + 2 * fade_len => {
                    let pad = edge.min(len / 4);
                    let u =
                        smooth((a as f64 - pad as f64) / (len - pad - lead.min(len / 4)) as f64);
                    l + (r - l) * u
                }
                (Some(l), _) if a < edge + fade_len => l * fade(a, edge),
                (_, Some(r)) if b < lead + fade_len => r * fade(b, lead),
                _ => continue,
            };
            *goal = Goal { shift, weight: 1. };
        }
    }
    out.rotate_right(first);
}

// The min-max displacement anchor need not be reachable on both ends
// of a short leg. Intersect the horizontal sections of the reach balls
// translated by the allowed root radius. Only replace the midrange if
// a single, bounded translation works across the *whole* contact.
fn feasible_center(
    initial: V,
    goals: &[Goal],
    limbs: &[Limb],
    opt: Options,
    budget: f64,
) -> Option<V> {
    let mut center = initial;
    for _ in 0..4 {
        let mut feasible = true;
        for (g, limb) in goals.iter().zip(limbs.iter().step_by(opt.chains)) {
            for (p, radius) in [
                (limb.c - limb.a + g.shift, limb.reach() + budget),
                (g.shift, budget + opt.max_limb),
            ] {
                let v = p + center;
                if v.dot(v) > radius * radius + 1e-12 {
                    let allowed = radius * radius - v.1 * v.1;
                    if allowed < 0. {
                        return None;
                    }
                    let xz = V(v.0, 0., v.2);
                    center = center + (xz.cap(allowed.sqrt()) - xz);
                    feasible = false;
                }
            }
        }
        if feasible {
            return Some(center);
        }
    }
    None
}

// Bisect the extra reach needed by the most demanding endpoint. Using
// the full budget as a default can force an otherwise avoidable hip dip.
fn balance(initial: V, goals: &[Goal], limbs: &[Limb], opt: Options) -> V {
    let mut lo = 0.;
    let mut hi = 0_f64;
    for (g, l) in goals.iter().zip(limbs.iter().step_by(opt.chains)) {
        let v = g.shift + initial;
        hi = hi
            .max((l.c - l.a + v).length() - l.reach())
            .max(v.length() - opt.max_limb);
    }
    let mut best = initial;
    for _ in 0..7 {
        if hi - lo < 0.0005 {
            break;
        }
        let budget = 0.5 * (lo + hi);
        if let Some(p) = feasible_center(initial, goals, limbs, opt, budget) {
            best = p;
            hi = budget;
        } else {
            lo = budget;
        }
    }
    // Keep some weight on the smallest worst-case edit. Optimising only
    // reach can otherwise move almost the entire stride to a single edge.
    initial + (best - initial) * 0.75
}

fn label(
    data: &[f64],
    limbs: &[Limb],
    c: usize,
    opt: Options,
    out: &mut [Goal],
    walk: Option<(Change<'_>, f64)>,
    flow: bool,
) -> Result<(), Error> {
    let n = out.len();
    let row = |i: usize| &data[(i * opt.chains + c) * ROW..][..ROW];
    let active = |i: usize| row(i)[12] == 1.;
    if opt.looped && active(0) != active(n) {
        return Err(Error::Loop);
    }
    let start = if opt.looped {
        if let Some(i) = (0..n).find(|&i| !active(i)) {
            i
        } else {
            if walk.is_some_and(|(change, _)| change.between(0, n).length() > 0.)
                || (V::from(&row(n)[9..]) - V::from(&row(0)[9..])).length() > 1e-5
            {
                return Err(Error::Loop);
            }
            0
        }
    } else {
        0
    };
    let arc = matches!(
        walk,
        Some((Change::Estimate(crate::walk::Drift::Turn(_)), _))
    );
    let mut t = start;
    while t < start + n {
        if !active(t % n) {
            t += 1;
            continue;
        }
        let first = t;
        let mut drift = V::ZERO;
        let (mut lo, mut hi) = (V::ZERO, V::ZERO);
        while t < start + n && active(t % n) {
            if t != first {
                // At a transfer use the OLD pivot on the incoming edge, the
                // NEW pivot on the outgoing one. The duplicate endpoint keeps
                // the step unwrapped across a travelling seam.
                let prev = (t - 1) % n;
                drift = if let Some((change, _)) = walk {
                    change.between(first, t)
                } else {
                    drift + V::from(&row(prev + 1)[13..]) - V::from(&row(prev)[9..])
                };
            }
            if !arc {
                lo.0 = lo.0.min(drift.0);
                lo.2 = lo.2.min(drift.2);
                hi.0 = hi.0.max(drift.0);
                hi.2 = hi.2.max(drift.2);
            }
            let q = row(t % n);
            out[t % n] = Goal {
                shift: V(
                    -drift.0,
                    if walk.is_some() { 0. } else { q[16] - q[10] },
                    -drift.2,
                ),
                weight: 1.,
            };
            t += 1;
        }
        // For a circular arc of at most pi, the chord midpoint minimizes
        // the worst Euclidean edit, independent of global orientation.
        // On arbitrary trajectories minimize each axis separately.
        let center = if arc { drift * 0.5 } else { (hi + lo) * 0.5 };
        let center =
            if !opt.looped && opt.mode == 1 && opt.max_root > 0. && c < 2 && opt.chains >= 2 {
                let targets = &out[first..t];
                let poses = &limbs[first * opt.chains + c..];
                if flow {
                    balance(center, targets, poses, opt)
                } else {
                    feasible_center(center, targets, poses, opt, opt.max_root).unwrap_or(center)
                }
            } else {
                center
            };
        for j in first..t {
            out[j % n].shift = out[j % n].shift + center;
        }
    }
    if opt.blend == 0 || flow {
        return Ok(());
    }
    if let Some((change, hz)) = walk {
        swing(out, change, hz, opt.blend, opt.looped);
        return Ok(());
    }
    // Extend support edits into free space. Do not erode a single labelled
    // frame. Adjacent short releases cross-fade without summing two offsets.
    let fade = |i: usize| {
        let s = 1. - i as f64 / (opt.blend + 1) as f64;
        s * s * (3. - 2. * s)
    };
    for i in 0..n {
        if active(i) {
            continue;
        }
        let mut shift = V::ZERO;
        let mut w = 0.;
        for back in [true, false] {
            for k in 1..=opt.blend.min(n - 1) {
                if !opt.looped && (if back { k > i } else { i + k >= n }) {
                    break;
                }
                let j = if back { (i + n - k) % n } else { (i + k) % n };
                if active(j) {
                    let a = fade(k);
                    shift = shift + out[j].shift * a;
                    w += a;
                    break;
                }
            }
        }
        if w > 0. {
            out[i] = Goal {
                shift: shift * (1. / w),
                weight: w.min(1.),
            };
        }
    }
    Ok(())
}

fn store(p: &mut [f64], leg: Limb, root: V, desired: V, weight: f64, pose: (V, V)) {
    let (middle, end) = pose;
    root.store(&mut p[17..]);
    middle.store(&mut p[20..]);
    end.store(&mut p[23..]);
    (root + desired).store(&mut p[26..]);
    p[29] = (end - leg.c - root - desired).length();
    p[30] = weight;
    p[31] = f64::from(p[29] > 1e-7);
}

/// Repair a frame-major slab in place. See `ABI.md` for the channel layout.
/// Returns an error before writing outputs if any row is malformed.
pub fn solve(data: &mut [f64], opt: Options) -> Result<(), Error> {
    run(data, opt, None)
}

/// Preserve rolling forefoot motion on a continuous walk. Use the
/// output of `detect` with two single-marker feet first. Insufficient
/// evidence leaves the slab untouched; do not assume that a foot is fixed.
pub fn solve_walk(data: &mut [f64], opt: Options, hz: f64) -> Result<(), Error> {
    if opt.looped || !(1.0..=2000.0).contains(&hz) {
        return Err(Error::Options);
    }
    run(data, opt, Some(Walk::Estimate(hz, false, None)))
}

/// As `solve_walk`, but allow repeated opposing, rigid-shoe arcs when
/// ordinary roll evidence fails. Intended for explicit style preservation.
pub fn solve_expressive(data: &mut [f64], opt: Options, hz: f64) -> Result<(), Error> {
    if opt.looped || !(1.0..=2000.0).contains(&hz) {
        return Err(Error::Options);
    }
    run(data, opt, Some(Walk::Estimate(hz, true, None)))
}

/// Estimate drift on a steady arc with the signed lateral distance from
/// the mean hip midpoint to the pivot in metres. Positive along (-fz, fx)
/// for planar forward (fx, fz). Not a path, speed or global coordinate.
pub fn solve_turn(data: &mut [f64], opt: Options, hz: f64, offset: f64) -> Result<(), Error> {
    if opt.looped || !(1.0..=2000.0).contains(&hz) || !(-1.0..=1.0).contains(&offset) {
        return Err(Error::Options);
    }
    run(data, opt, Some(Walk::Estimate(hz, false, Some(offset))))
}

/// Compensate a known constant change in world X/Z velocity in m/s.
/// Unlike estimation, this works on one cycle. The first two chains are
/// the feet. Preserve their authored motion, including any pre-existing slip.
pub fn solve_delta(data: &mut [f64], opt: Options, hz: f64, delta: [f64; 2]) -> Result<(), Error> {
    if !(1.0..=2000.0).contains(&hz) || opt.chains < 2 || !delta.iter().all(|v| v.abs() <= 1e3) {
        return Err(Error::Options);
    }
    let step = V(delta[0] / hz, 0., delta[1] / hz);
    run(data, opt, Some(Walk::Known(step, hz)))
}

/// Remove a sampled change in planar carrier displacement, not the
/// original motion. After detection place the cumulative X/Z change (m)
/// in columns 18/19 of the first row of each frame. See ABI.md.
pub fn solve_path(data: &mut [f64], opt: Options, hz: f64) -> Result<(), Error> {
    if !(1.0..=2000.0).contains(&hz) || opt.chains < 2 {
        return Err(Error::Options);
    }
    run(data, opt, Some(Walk::Path(hz)))
}

enum Walk {
    Estimate(f64, bool, Option<f64>),
    Known(V, f64),
    Path(f64),
}

fn run(data: &mut [f64], opt: Options, policy: Option<Walk>) -> Result<(), Error> {
    if !opt.valid() {
        return Err(Error::Options);
    }
    if data.len() != opt.frames * opt.chains * ROW {
        return Err(Error::Size);
    }
    let n = opt.frames - usize::from(opt.looped);
    let limbs: Vec<Limb> = data
        .as_chunks::<ROW>()
        .0
        .iter()
        .map(|p| {
            if !p[..17].iter().all(|v| v.abs() <= 1e6) || !matches!(p[12], 0. | 1.) {
                return Err(Error::Sample);
            }
            Limb::read(p).ok_or(Error::Sample)
        })
        .collect::<Result<_, _>>()?;
    let estimate;
    let walk = match policy {
        Some(Walk::Known(step, rate)) => Some((Change::Uniform(step), rate)),
        Some(Walk::Estimate(rate, expressive, pivot)) => {
            estimate =
                crate::walk::drift(data, opt, rate, expressive, pivot).ok_or(Error::Evidence)?;
            Some((Change::Estimate(&estimate), rate))
        }
        Some(Walk::Path(rate)) => {
            let width = opt.chains * ROW;
            if !data
                .chunks_exact(width)
                .all(|p| p[18].abs() <= 1e6 && p[19].abs() <= 1e6)
            {
                return Err(Error::Sample);
            }
            Some((
                Change::Path {
                    rows: data,
                    width,
                    period: n,
                },
                rate,
            ))
        }
        None => None,
    };
    let flow = flow::eligible(data, &limbs, opt);
    let mut goals = vec![Goal::default(); n * opt.chains];
    for (c, slice) in goals.chunks_exact_mut(n).enumerate() {
        label(data, &limbs, c, opt, slice, walk.filter(|_| c < 2), flow)?;
    }
    let mut roots = vec![V::ZERO; n];
    if flow {
        flow::anticipate(&mut roots, &goals, &limbs, opt, walk.is_some());
    } else if opt.mode != 2 && opt.max_root > 0. {
        let goal = |i: usize, c: usize| goals[c * n + i];
        for (i, r) in roots.iter_mut().enumerate() {
            let mut weight = 0.;
            for c in 0..opt.chains {
                let g = goal(i, c);
                *r = *r + g.shift * g.weight;
                weight += g.weight;
            }
            *r = (*r * (1. / weight.max(1.))).cap(opt.max_root);
        }
        if opt.mode == 1 {
            // Low pass common motion, then put the root inside each active
            // reach ball. Incompatible requests remain measurable, not NaN.
            let mut smooth = roots.clone();
            for _ in 0..4 {
                for (i, x) in smooth.iter_mut().enumerate() {
                    let a = if i == 0 && !opt.looped {
                        0
                    } else {
                        (i + n - 1) % n
                    };
                    let b = if i + 1 == n && !opt.looped {
                        i
                    } else {
                        (i + 1) % n
                    };
                    *x = (roots[a] + roots[b] + roots[i] * 2.) * 0.25;
                    for _ in 0..4 {
                        let before = *x;
                        for c in 0..opt.chains {
                            let g = goal(i, c);
                            if g.weight != 1. {
                                continue;
                            }
                            let limb = limbs[i * opt.chains + c];
                            let v = (limb.c - limb.a) + g.shift - *x;
                            *x = (*x + (v - limb.project(v))).cap(opt.max_root);
                            *x = (g.shift - (g.shift - *x).cap(opt.max_limb)).cap(opt.max_root);
                        }
                        if (*x - before).length() < 1e-9 {
                            break;
                        }
                    }
                }
                core::mem::swap(&mut roots, &mut smooth);
            }
        }
    }
    for (index, p) in data.as_chunks_mut::<ROW>().0.iter_mut().enumerate() {
        let t = index / opt.chains % n;
        let g = goals[index % opt.chains * n + t];
        let root = roots[t];
        let leg = limbs[index];
        let desired = (g.shift - root) * g.weight;
        let edit = if opt.mode == 0 {
            V::ZERO
        } else {
            desired.cap(opt.max_limb)
        };
        let pose = if flow && edit.dot(edit) > 1e-24 {
            let guide = flow::guide(&limbs, opt, n, t, index % opt.chains);
            leg.guided(root, flow::soft_limit(leg, root, edit, opt), guide)
        } else {
            leg.repair(root, edit)
        };
        store(p, leg, root, desired, g.weight, pose);
    }
    if flow {
        flow::bridge(data, &limbs, opt, n);
    }
    Ok(())
}
