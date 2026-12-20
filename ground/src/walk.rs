//! Infer a shared translation error from rolling forefeet on a continuous take.
//! Estimation never sees the clean path, gameplay parameters or load windows.
#![forbid(unsafe_code)]
use crate::geometry::V;
use crate::{Options, ROW};

fn median(v: &mut [f64]) -> f64 {
    let n = v.len();
    let (left, mid, _) = v.select_nth_unstable_by(n / 2, f64::total_cmp);
    if !n.is_multiple_of(2) {
        *mid
    } else {
        (*mid + left.iter().copied().fold(f64::NEG_INFINITY, f64::max)) * 0.5
    }
}

fn horizontal(p: &[f64]) -> V {
    V(p[0], 0., p[2])
}

fn side(v: V) -> V {
    V(-v.2, 0., v.0)
}

fn rotate(v: V, angle: f64) -> V {
    let (s, c) = angle.sin_cos();
    V(v.0 * c - v.2 * s, v.1, v.2 * c + v.0 * s)
}

// Distance between two samples is all the plant solver needs. Keep straight
// motion analytical; tabulate the rotating integral only for curved takes.
pub(crate) enum Drift {
    Straight {
        step: V,
        slope: V,
        change: Option<f64>,
    },
    Turn(Vec<V>),
}

impl Drift {
    pub(crate) fn between(&self, a: usize, b: usize) -> V {
        match self {
            Self::Straight {
                step,
                slope,
                change,
            } => {
                let (x, y) = (a as f64, b as f64);
                let scale = match change {
                    Some(t) => (y - t).max(0.) - (x - t).max(0.),
                    None => (y - x) * (y + x) * 0.5,
                };
                *step * (y - x) + *slope * scale
            }
            Self::Turn(path) => path[b] - path[a],
        }
    }
}

struct Take<'a> {
    rows: &'a [f64],
    width: usize,
    last: usize,
    hz: f64,
}

impl Take<'_> {
    fn row(&self, i: usize, leg: usize) -> &[f64] {
        &self.rows[i * self.width + leg * ROW..][..ROW]
    }
    fn hips(&self, i: usize) -> V {
        (horizontal(self.row(i, 0)) + horizontal(self.row(i, 1))) * 0.5
    }

    // Relative positions distinguish a local foot collision from a jump
    // in the velocity of the whole rig. A kink between keys produces two
    // adjacent second differences. Subtract the local smooth background.
    fn switch(&self, forward: V) -> Option<f64> {
        let margin = (self.hz * 0.25).ceil().max(3.) as usize;
        let mut best = 0.08;
        let mut time = None;
        for f in margin..self.last.saturating_sub(margin) {
            let mut kicks = [0.; 8];
            for (m, kick) in kicks.iter_mut().enumerate() {
                let at = |i| horizontal(&self.row(i, m / 4)[3 * (m % 4)..]);
                let edge = |i| (at(i + 1) - at(i)).dot(forward);
                *kick = self.hz
                    * (1.5 * (edge(f + 1) - edge(f - 1)) - 0.5 * (edge(f + 3) - edge(f - 3)));
            }
            // A local heel collision can dominate a bare median. Penalize
            // the interquartile spread before selecting the shared kink.
            kicks.sort_unstable_by(f64::total_cmp);
            let common = 0.5 * (kicks[3] + kicks[4]).abs();
            let score = common - 0.25 * (kicks[5] - kicks[2]);
            if score > best {
                best = score;
                time = Some(f as f64 + 0.5);
            }
        }
        time
    }
}

// Integrate unit forward velocity under constant yaw, relative to mid-take.
fn arc(angle: f64) -> V {
    let (s, c) = angle.sin_cos();
    V(s, 0., 1. - c)
}

struct Turn {
    rate: f64,
    mid: f64,
    center: V,
    tangent: V,
}

impl Turn {
    fn fit(take: &Take) -> Option<Self> {
        let n = take.last + 1;
        let mid = take.last as f64 * 0.5;
        let block = n / 4;
        // Chords of two equal half intervals; average over a block to
        // suppress hip sway. No fixed axis, origin or known turn angle.
        let chord = |i| (i..i + block).fold(V::ZERO, |v, j| v + take.hips(j)) * (1. / block as f64);
        let span = (n - block) / 2;
        let m = chord(span);
        let a = m - chord(0);
        let b = chord(2 * span) - m;
        let rate = side(a).dot(b).atan2(a.dot(b)) / span as f64;
        if !(0.5..=std::f64::consts::PI).contains(&(rate.abs() * take.last as f64)) {
            return None;
        }
        // Fit H(t) = center + integral R(wt) tangent dt by centred least
        // squares. Translation of the world must not change the estimate.
        let mut pos = V::ZERO;
        let mut basis = V::ZERO;
        let mut sum = V::ZERO;
        let mut norm = 0.;
        let origin = take.hips(0);
        for i in 0..n {
            let p = take.hips(i) - origin;
            let q = arc(rate * (i as f64 - mid)) * (1. / (rate * take.hz));
            pos = pos + p;
            basis = basis + q;
            sum = sum + V(q.dot(p), 0., side(q).dot(p));
            norm += q.dot(q);
        }
        let mean = pos * (1. / n as f64);
        let tangent = (sum - V(basis.dot(mean), 0., side(basis).dot(mean)))
            * (1. / (norm - basis.dot(basis) / n as f64));
        let center =
            origin + mean - (tangent * basis.0 + side(tangent) * basis.2) * (1. / n as f64);
        Some(Self {
            rate,
            mid,
            center,
            tangent,
        })
    }

    fn angle(&self, f: usize) -> f64 {
        self.rate * (f as f64 - self.mid)
    }

    // Unwind both body yaw and the carrier's arc. A toe a metre in
    // front of the origin would otherwise look like transverse skating.
    fn unwind(&self, p: V, f: usize, hz: f64) -> V {
        let angle = self.angle(f);
        let q = arc(angle) * (1. / (self.rate * hz));
        rotate(
            p - self.center - self.tangent * q.0 - side(self.tangent) * q.2,
            -angle,
        )
    }
}

// Each complete support casts one vote, independent of stance duration.
struct Stroke {
    samples: [usize; 3],
    velocity: V,
}

impl Stroke {
    // Average two secants, avoiding strike and release. Evaluate the
    // candidate motion on exactly those same edges, including any kink.
    fn secant(&self, position: impl Fn(usize) -> f64) -> f64 {
        let [a, b, c] = self.samples;
        let x = position(a);
        0.5 * ((position(b) - x) / (b - a) as f64 + (position(c) - x) / (c - a) as f64)
    }
    fn predictor(&self, change: Option<f64>) -> f64 {
        match change {
            Some(frame) => self.secant(|i| (i as f64 - frame).max(0.)),
            None => self.secant(|i| 0.5 * (i * i) as f64),
        }
    }
}

// Measured before rejecting individual secants. A toe still descending into
// support biases a horizontal speed estimate; force labels are never inputs.
#[derive(Default)]
struct Landing {
    steps: usize,
    duration: f64,
    drop: f64,
}

impl Landing {
    fn descent(&self) -> f64 {
        (self.drop / (0.3 * self.duration)).clamp(-0.06, 0.06)
    }
    fn settled(&self) -> f64 {
        let duration = self.duration / self.steps as f64;
        ((duration - 0.30) / 0.35).clamp(0., 1.) * (1. - self.descent() / 0.02).clamp(0., 1.)
    }
}

enum Window {
    Middle,
    Late,
    Whole,
}

fn collect(
    take: &Take,
    turn: Option<&Turn>,
    leg: usize,
    window: &Window,
    landing: &mut Landing,
) -> Option<Vec<Stroke>> {
    let min_edges = (0.16 * take.hz).ceil().max(4.) as usize;
    let mut strokes = Vec::new();
    let mut start = 0;
    let mut bowed = 0;
    let mut complete = 0;
    for i in 0..=take.last {
        let r = take.row(i, leg);
        if r[12] != 0. {
            if r[10] != r[16] || r[9..12] != r[13..16] {
                return None;
            }
            continue;
        }
        if start > 0 && i - start > min_edges {
            let edges = i - start - 1;
            let at = |t: usize| start + (edges * t + 50) / 100;
            let point = |k| V::from(&take.row(k, leg)[9..]);
            // On turns a rigid keyed shoe can repeat a strongly bowed
            // horizontal stroke on every lap. Even perfectly consistent
            // secants then give a false speed change. A curved rigid
            // stroke requires the expressive model or explicit guidance.
            if turn.is_some() && !matches!(window, Window::Whole) {
                complete += 1;
                let [x, y, z] = [20, 50, 80].map(at);
                let lever = |k| (point(k) - V::from(&take.row(k, leg)[6..])).length();
                let mid = take.row(y, leg);
                let length = (V::from(mid) - V::from(&mid[3..])).length()
                    + (V::from(&mid[3..]) - V::from(&mid[6..])).length();
                let bend = point(y) - (point(x) + point(z)) * 0.5;
                if (lever(x) - lever(y)).abs().max((lever(z) - lever(y)).abs()) < 1e-6
                    && bend.0.hypot(bend.2) > 0.015 * length
                {
                    bowed += 1;
                }
            }
            // A rigid shoe bobbing as a whole is not a rolling forefoot,
            // even if both strokes have the same apparent sideways drift.
            let mid = at(50);
            let rigid_arch = point(start).1.min(point(i - 1).1) - point(mid).1 >= 0.025 && {
                let lever = |k| {
                    let row = take.row(k, leg);
                    let v = V::from(&row[9..]) - V::from(&row[6..]);
                    turn.map_or(v, |t| rotate(v, -t.angle(k)))
                };
                let center = lever(mid);
                (lever(start) - center)
                    .length()
                    .max((lever(i - 1) - center).length())
                    <= 0.01
            };
            if rigid_arch != matches!(window, Window::Whole) {
                start = i + 1;
                continue;
            }
            let phases = match window {
                Window::Middle => {
                    landing.steps += 1;
                    landing.duration += edges as f64 / take.hz;
                    landing.drop += point(at(20)).1 - point(at(50)).1;
                    [20, 70, 80]
                }
                Window::Late => [35, 80, 90],
                // A strongly arched stroke with an untranslated ankle-to-toe
                // lever is not a low rolling toe. Use the complete chord once.
                Window::Whole => [0, 100, 100],
            };
            let samples = phases.map(at);
            let [a, b, c] = samples.map(point);
            if (a.1 - b.1).abs().max((a.1 - c.1).abs()) <= 0.02 {
                let [p, q, r] = samples.map(|k| {
                    let v = horizontal(&take.row(k, leg)[9..]);
                    turn.map_or(v, |t| t.unwind(v, k, take.hz))
                });
                let [x, y, z] = samples;
                let velocity = ((q - p) * (1. / (y - x) as f64) + (r - p) * (1. / (z - x) as f64))
                    * (0.5 * take.hz)
                    + turn.map_or(V::ZERO, |t| t.tangent);
                strokes.push(Stroke { samples, velocity });
            }
        }
        start = i + 1;
    }
    (strokes.len() >= 2 && !(bowed >= 2 && bowed * 2 > complete)).then_some(strokes)
}

// Within-foot regression: a persistent difference between the two shoes
// must not masquerade as acceleration. Compare the residuals of the
// smooth trend and the independently located shock against constant speed.
#[derive(Default)]
struct Trend {
    change: Option<f64>,
    slope: f64,
    gain: f64,
}

impl Trend {
    fn fit(&mut self, feet: &[Vec<Stroke>; 2], change: Option<f64>, last: usize) {
        let (mut xx, mut xy, mut yy) = (0., 0., 0.);
        for strokes in feet {
            let (mut mx, mut my) = (0., 0.);
            for (i, s) in strokes.iter().enumerate() {
                let x = s.predictor(change);
                let y = s.velocity.0;
                let (dx, dy) = (x - mx, y - my);
                mx += dx / (i + 1) as f64;
                my += dy / (i + 1) as f64;
                xx += dx * (x - mx);
                xy += dx * (y - my);
                yy += dy * (y - my);
            }
        }
        if xx <= 1e-8 || yy <= 1e-8 {
            return;
        }
        let slope = xy / xx;
        let gain = slope * xy / yy;
        let extent = if change.is_some() { 1. } else { last as f64 };
        if gain > self.gain.max(0.85) && slope.abs() * extent > 0.06 {
            *self = Self {
                change,
                slope,
                gain,
            };
        }
    }
}

fn consensus(feet: &[Vec<Stroke>; 2], whole: bool) -> Option<V> {
    let mut scratch = Vec::new();
    let mut votes = [V::ZERO; 2];
    for (strokes, vote) in feet.iter().zip(&mut votes) {
        let mut statistic = |f: &dyn Fn(V) -> f64| {
            scratch.clear();
            scratch.extend(strokes.iter().map(|s| f(s.velocity)));
            median(&mut scratch)
        };
        *vote = V(statistic(&|v| v.0), 0., statistic(&|v| v.2));
        // A whole group of fast, slipping steps can be hidden behind a
        // majority of slow steps. Do not silently flatten a missed change.
        if strokes.iter().any(|s| (s.velocity.0 - vote.0).abs() > 0.12) {
            return None;
        }
        if statistic(&|p| (p - *vote).length()) > if whole { 0.02 } else { 0.055 } {
            return None;
        }
    }
    let [a, b] = votes;
    let mean = (a + b) * 0.5;
    // Opposed side-to-side strokes cancel only when the forward estimates
    // agree and the net transverse signal is below the noise floor.
    let symmetric = a.2 * b.2 < 0.
        && mean.2.abs() < 0.025
        && a.2.abs().max(b.2.abs()) < if whole { 0.2 } else { 0.06 };
    if whole {
        if !symmetric || (a.0 - b.0).abs() > 0.025 || feet.iter().any(|s| s.len() < 3) {
            return None;
        }
    } else if (a.0 - b.0).abs() > 0.06 || !symmetric && (a - b).length() > 0.06 {
        return None;
    }
    Some(mean)
}

pub(crate) fn drift(
    data: &[f64],
    opt: Options,
    hz: f64,
    expressive: bool,
    pivot: Option<f64>,
) -> Option<Drift> {
    let min_edges = (0.16 * hz).ceil().max(4.) as usize;
    if opt.chains < 2 || opt.frames < 2 * min_edges + 5 {
        return None;
    }
    let take = Take {
        rows: data,
        width: opt.chains * ROW,
        last: opt.frames - 1,
        hz,
    };
    let travel = take.hips(take.last) - take.hips(0);
    if travel.length() * hz < 0.2 * take.last as f64 {
        return None;
    }
    let turn = Turn::fit(&take);
    if pivot.is_some() && turn.is_none() {
        return None;
    }
    let axis = turn.as_ref().map_or(travel, |t| t.tangent);
    if axis.length() < 1e-8 {
        return None;
    }
    let forward = axis * (1. / axis.length());
    let estimate = |whole| fit(&take, turn.as_ref(), forward, whole, pivot.unwrap_or(0.));
    estimate(false).or_else(|| if expressive { estimate(true) } else { None })
}

fn fit(take: &Take, turn: Option<&Turn>, forward: V, whole: bool, pivot: f64) -> Option<Drift> {
    let hz = take.hz;
    // Whole strokes include fast-moving endpoints: a one-sample boundary
    // error is more costly there. Leave small constant changes alone.
    let deadband = if whole { 0.05 } else { 0.025 };
    let significant = |x: f64| if x.abs() < deadband { 0. } else { x };
    let project = |window, landing: &mut Landing| {
        let mut strokes = [
            collect(take, turn, 0, &window, landing)?,
            collect(take, turn, 1, &window, landing)?,
        ];
        for s in strokes.iter_mut().flatten() {
            s.velocity = V(s.velocity.dot(forward), 0., s.velocity.dot(side(forward)));
        }
        Some(strokes)
    };
    let mut landing = Landing::default();
    let mut feet = project(
        if whole { Window::Whole } else { Window::Middle },
        &mut landing,
    )?;
    if let Some(t) = turn {
        // Estimate the direction of progression from relative leg motion;
        // the pelvis tangent alone can be offset by the walker's lean.
        let v = if whole {
            consensus(&feet, true)?
        } else {
            // Each window must pass the same bilateral test on its own.
            // If strike is ambiguous, release can still carry the vote.
            let middle = consensus(&feet, false);
            let weight = landing.settled();
            let late = || {
                project(Window::Late, &mut Landing::default())
                    .and_then(|pair| consensus(&pair, false))
            };
            let mut vote = match middle {
                Some(v) if weight > 0. => late().map_or(v, |w| v + (w - v) * weight),
                Some(v) => v,
                None => late()?,
            };
            vote.0 -= 0.05 * landing.descent();
            vote
        };
        let belt = t.tangent - forward * v.0 - side(forward) * v.2;
        if belt.length() < 0.2 {
            return None;
        }
        let forward = belt * (1. / belt.length());
        // At fixed angular speed a lateral displacement of the pivot
        // adds omega * offset to the speed at the hip midpoint. Remove
        // only an offset measured by the caller, never a world coordinate.
        let speed = significant(t.tangent.dot(forward) - belt.length() - t.rate * hz * pivot);
        if speed.abs() > 0.6 {
            return None;
        }
        let distance = speed / (t.rate * hz);
        let path = (0..=take.last)
            .map(|i| {
                let q = arc(t.angle(i));
                (forward * q.0 + side(forward) * q.2) * distance
            })
            .collect();
        return Some(Drift::Turn(path));
    }
    let (mut lo, mut hi) = (f64::INFINITY, f64::NEG_INFINITY);
    for s in feet.iter().flatten() {
        lo = lo.min(s.velocity.0);
        hi = hi.max(s.velocity.0);
    }
    let mut fit = Trend::default();
    if hi - lo > 0.06 {
        fit.fit(&feet, None, take.last);
        if let Some(k) = take.switch(forward) {
            fit.fit(&feet, Some(k), take.last);
        }
        for s in feet.iter_mut().flatten() {
            s.velocity.0 -= fit.slope * s.predictor(fit.change);
        }
    }
    let mut v = consensus(&feet, whole)?;
    if !whole {
        v.0 -= 0.20 * landing.descent();
    }
    let start = if fit.slope == 0. {
        significant(v.0)
    } else {
        v.0
    };
    let step = forward * start + side(forward) * significant(v.2);
    let slope = forward * fit.slope;
    let end = step
        + slope
            * if fit.change.is_some() {
                1.
            } else {
                take.last as f64
            };
    if step.length().max(end.length()) > 0.6 {
        return None;
    }
    Some(Drift::Straight {
        step: step * (1. / hz),
        slope: slope * (1. / hz),
        change: fit.change,
    })
}
