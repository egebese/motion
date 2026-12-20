//! Infer contacts from world-space observations; no phase or action labels.
#![forbid(unsafe_code)]
use crate::geometry::V;
use crate::{Error, ROW, valid_shape};

#[derive(Clone, Copy)]
struct Sample {
    heel: V,
    toe: V,
}

impl Sample {
    fn read(row: &[f64]) -> Self {
        Self {
            heel: V::from(&row[9..]),
            toe: V::from(&row[13..]),
        }
    }

    fn point(self, pivot: u8) -> V {
        match pivot {
            2 => self.toe,
            3 => (self.heel + self.toe) * 0.5,
            _ => self.heel,
        }
    }

    fn low(self) -> f64 {
        self.heel.1.min(self.toe.1)
    }
}

// Uniformly changing both leg lengths multiplies the hip-to-ankle vector
// by s. In a planted frame the observed sole height therefore satisfies
// y - floor = offset + (1 - 1/s) * (ankle_y - hip_y). Estimate this line
// using the better supporting leg in each frame, without a stance schedule.
// This is a virtual reference for classification ONLY: the physical solve
// still sees the new lengths, unmodified markers and the requested floor.
#[derive(Clone, Copy, Default)]
struct Calibration {
    slope: f64,
    offset: f64,
}

impl Calibration {
    fn observe(self, row: &[f64]) -> Sample {
        let mut sample = Sample::read(row);
        if self.slope != 0. {
            let shift = (V::from(&row[6..]) - V::from(row)) * self.slope + V(0., self.offset, 0.);
            sample.heel = sample.heel - shift;
            sample.toe = sample.toe - shift;
        }
        sample
    }

    fn fit(data: &[f64], chains: usize, n: usize, floor: f64) -> Option<Self> {
        let mut soles = (0..chains).filter(|c| data[c * ROW + 16] == 0.);
        let (left, right) = (soles.next()?, soles.next()?);
        if soles.next().is_some() || n < 12 {
            return None;
        }
        let point = |f: usize, c: usize| {
            let row = &data[(f * chains + c) * ROW..];
            (row[7] - row[1], Sample::read(row).low() - floor)
        };
        let mut line = Self::default();
        for pass in 0..4 {
            let error = |(x, y): (f64, f64)| (y - line.slope * x - line.offset).abs();
            let (mut sx, mut sy, mut xx, mut xy) = (0., 0., 0., 0.);
            let mut inliers = [0; 2];
            for f in 0..n {
                let (a, b) = (point(f, left), point(f, right));
                let use_b = if pass == 0 {
                    b.1 < a.1
                } else {
                    error(b) < error(a)
                };
                let (x, y) = if use_b { b } else { a };
                if error((x, y)) < 0.001 {
                    inliers[usize::from(use_b)] += 1;
                }
                sx += x;
                sy += y;
                xx += x * x;
                xy += x * y;
            }
            // Don't reinterpret already grounded clips or extrapolate from
            // one foot, an idle pose, short glimpses or long aerial phases.
            let good = inliers[0] + inliers[1];
            if (pass == 0 && good * 2 >= n)
                || (pass == 3 && (good * 10 < 9 * n || inliers.iter().any(|k| k * 5 < n)))
            {
                return None;
            }
            let count = n as f64;
            let variance = xx - sx * sx / count;
            if variance < 0.01_f64.powi(2) * count {
                return None;
            }
            let slope = (xy - sx * sy / count) / variance;
            line = Self {
                slope,
                offset: (sy - slope * sx) / count,
            };
        }
        ((0.02..=0.35).contains(&line.slope.abs()) && line.offset.abs() <= 0.25).then_some(line)
    }
}

// A support constrains an edge, not just a frame. A foot rolling onto its
// toes must use the same material point at BOTH ends of each edge.
fn pivot(a: Sample, b: Sample) -> u8 {
    let tilt = a.heel.1 + b.heel.1 - a.toe.1 - b.toe.1;
    if tilt.abs() < 0.0002 {
        3
    } else if tilt > 0. {
        2
    } else {
        1
    }
}

// Keep runs containing a sustained quiet interval. Rotate a cycle at an
// actual free edge, so a stance that crosses the seam is tested only once.
fn debounce(edges: &mut [u8], quiet: &[bool], looped: bool, hz: f64) {
    let n = edges.len();
    let start = if looped {
        edges.iter().position(|&x| x == 0).unwrap_or(0)
    } else {
        0
    };
    let mut i = start;
    while i < start + n {
        if edges[i % n] == 0 {
            i += 1;
            continue;
        }
        let first = i;
        let mut core = 0;
        while i < start + n && edges[i % n] != 0 {
            core += usize::from(quiet[i % n]);
            i += 1;
        }
        if ((i - first) as f64) < 0.045 * hz || (core as f64) < 0.020 * hz {
            for k in first..i {
                edges[k % n] = 0;
            }
        }
    }
}

// Repeated imported keys can hold a low pose while a separate parent
// keeps translating or yawing. A short hold may connect approach to a
// quiet core but may never establish one. Look at rigid-invariant distances
// and heights; a low moving toe alone is insufficient evidence.
fn bridge_holds(
    edges: &mut [u8],
    row: impl Fn(usize) -> Sample,
    rigid: impl Fn(usize) -> bool,
    level: f64,
    scale: f64,
    hz: f64,
) {
    let n = edges.len();
    let low = |f| (row(f).low() - level).abs() < 0.03 * scale;
    let pad = (0.06 * hz).round() as usize;
    let mut i = 0;
    while i < n {
        if edges[i] != 0 || !low(i) || !rigid(i) {
            i += 1;
            continue;
        }
        let start = i;
        while i < n && low(i + 1) && rigid(i) {
            i += 1;
        }
        if i == start {
            i += 1;
            continue;
        }
        if !((0.015 * hz).max(2.)..=0.1 * hz).contains(&((i - start) as f64)) {
            continue;
        }
        let mut a = start;
        let mut b = i;
        while a > start.saturating_sub(pad) && low(a - 1) {
            a -= 1;
        }
        while b < n.min(i + pad) && low(b + 1) {
            b += 1;
        }
        edges[a..b].fill(1);
    }
}

/// Convert joint and candidate-marker observations into the input of `solve`.
/// See ABI.md for marker conventions. Slot 17 reports the selected pivot until
/// overwritten by the solve. The input's contact flags are never inspected.
pub fn detect(
    data: &mut [f64],
    frames: usize,
    chains: usize,
    looped: bool,
    hz: f64,
    floor: f64,
) -> Result<(), Error> {
    if !valid_shape(frames, chains)
        || !(1.0..=2000.0).contains(&hz)
        || !(-1e6..=1e6).contains(&floor)
    {
        return Err(Error::Options);
    }
    if data.len() != frames * chains * ROW {
        return Err(Error::Size);
    }
    for (i, row) in data.as_chunks::<ROW>().0.iter().enumerate() {
        if !matches!(row[16], 0. | 1. | 2. | 3.)
            || row[16] != data[i % chains * ROW + 16]
            || !row[..12].iter().chain(&row[13..16]).all(|x| x.abs() <= 1e6)
        {
            return Err(Error::Sample);
        }
    }
    let n = frames - 1;
    let mut edges = vec![0_u8; n];
    let mut quiet = vec![false; n];
    let mut heights = vec![0.; frames];
    let fit = if looped {
        Calibration::fit(data, chains, n, floor)
    } else {
        None
    };
    for c in 0..chains {
        let base = |i| (i * chains + c) * ROW;
        let row = |i| &data[base(i)..][..ROW];
        let kind = row(0)[16] as u8;
        let calibration = fit.filter(|_| kind == 0).unwrap_or_default();
        let at = |i| calibration.observe(row(i));
        let arm = kind == 2;
        let length = (V::from(row(0)) - V::from(&row(0)[3..])).length()
            + (V::from(&row(0)[3..]) - V::from(&row(0)[6..])).length();
        let body = (length / if arm { 0.58 } else { 0.84 }).clamp(0.25, 4.);
        // A stylised rig can have a full-size shoe on very short shins.
        // The toe's roll radius affects excursion within a stance, NOT
        // whether its minimum height is consistent with the ground.
        let scale = if kind == 1 {
            let lever = (V::from(&row(0)[9..]) - V::from(&row(0)[6..])).length();
            body.max((lever / 0.18).min(1.0))
        } else {
            body
        };
        // A toe joint, wrist or ankle is normally above the ground. Estimate
        // its baseline from the lower tail, but don't treat a raised arm or
        // an airborne foot as a support just because it has a minimum.
        for (f, y) in heights.iter_mut().enumerate() {
            *y = at(f).low();
        }
        let low = *heights
            .select_nth_unstable_by(frames / 50, f64::total_cmp)
            .1;
        let folded = kind == 0 && low > floor + 0.04 * scale;
        let surface = kind == 0 && !folded;
        let level = if surface { floor } else { low };
        let joint = matches!(kind, 1 | 3);
        // A toe/ankle joint should sit above its sole. Small FK undershoot
        // is plausible, but a sustained low tail well below the specified
        // floor indicates missing world travel, not a second ground plane.
        let min_level = if joint { -0.035 } else { -0.075 };
        let possible = (level - floor) / body
            <= match kind {
                0 => 0.14,
                1 => 0.105,
                2 => 0.085,
                _ => 0.20,
            }
            && level >= floor + min_level * body;
        let mut a = at(0);
        for f in 0..n {
            let b = at(f + 1);
            let key = if kind == 0 { pivot(a, b) } else { 1 };
            let p = a.point(key);
            let q = b.point(key);
            let height = ((p.1 - level).abs().max((q.1 - level).abs())) / scale;
            let delta = (q - p) * (hz / scale);
            let speed = delta.0.hypot(delta.2);
            // Low, nearly horizontal supports can still have considerable
            // tangential velocity (that drift is the defect we're fixing).
            // Loose approach edges must connect to a quieter core below.
            let grounded = if joint {
                // Sparse running keys can plunge through the floor and back
                // between samples. Test vertical excursion rather than peak
                // vertical velocity; we preserve Y on joint-only markers.
                let hip = V::from(row(f + 1)) - V::from(row(f));
                let pace = hip.0.hypot(hip.2) * hz / scale;
                quiet[f] = height < 0.024 && speed < (0.50 + 0.28 * pace).min(1.8);
                // Before a delayed first key the entire pose can be held
                // while the game keeps advancing. A low, held pose may
                // extend a quiet plant but cannot establish one by itself.
                let held = looped && height < 0.024 && ((q - p) - hip).length() * hz < 1e-5;
                height < 0.055 && (speed < (0.90 + 0.36 * pace).min(2.4) || held)
            } else if folded || arm {
                // In a crawl a trailing boot can skim the ground for a long
                // time. Require a raised ankle resting on a steady toe box.
                let braced = row(f)[7] - floor > 0.18 * length
                    && a.heel.1 - a.toe.1 > 0.11 * scale
                    && (b.heel.1 - a.heel.1).abs() * hz < 0.06 * scale;
                quiet[f] = height < 0.001 && speed < 0.09;
                height < 0.003 && speed < 0.17 && delta.1.abs() < 0.10 && (!folded || braced)
            } else {
                // A reclining heel often slides intentionally under the hips.
                // Don't pin it just because it is close to the floor.
                let seated = row(f)[1] < row(f)[4] && row(f)[1] - floor < 0.35 * length;
                quiet[f] = height < 0.0015 && speed < if seated { 0.06 } else { 0.45 };
                // Fast roll amplifies tangential interpolation error at the
                // distal pivot, even when it stays within the floor band.
                let roll = ((b.heel.1 - b.toe.1) - (a.heel.1 - a.toe.1)).abs() * hz / scale;
                let limit = if seated {
                    0.12
                } else {
                    0.72 + (0.10 * roll).min(0.25)
                };
                height < 0.0045
                    && speed < limit
                    && delta.1.abs() < 0.28
                    && p.1.max(q.1) - floor < 0.0015 * scale
            };
            edges[f] = if possible && grounded { key } else { 0 };
            a = b;
        }
        if possible && !looped && kind == 1 {
            let rigid = |i| {
                let (p, q) = (row(i), row(i + 1));
                if [1, 4, 7, 10].iter().any(|&k| (p[k] - q[k]).abs() > 1e-7) {
                    return false;
                }
                let stride = |r: &[f64]| (V::from(&r[9..]) - V::from(r)).length();
                (stride(p) - stride(q)).abs() < 1e-6
            };
            bridge_holds(&mut edges, at, rigid, level, scale, hz);
        }
        debounce(&mut edges, &quiet, looped, hz);
        // A missing edge between two sustained runs has no free frame.
        // The frame solver will treat them as one stance. Carry the prior
        // pivot across this edge or a heel-to-toe change looks like drift
        // by the entire length of the foot. Handle the seam identically.
        for i in 0..n {
            if edges[i] == 0 && (looped || (i > 0 && i + 1 < n)) && edges[(i + 1) % n] != 0 {
                edges[i] = edges[(i + n - 1) % n];
            }
        }
        // A translated loop with no release cannot be pinned. Abstain,
        // rather than inventing a swing or breaking the travelling seam.
        if looped && !(0..n).any(|i| edges[i] == 0 && edges[(i + 1) % n] == 0) {
            let key = if edges[0] != 0 {
                edges[0]
            } else {
                edges[n - 1]
            };
            if (Sample::read(row(n)).point(key) - Sample::read(row(0)).point(key)).length() > 1e-5 {
                edges.fill(0);
            }
        }
        for f in 0..frames {
            let incoming = if f > 0 {
                edges[f - 1]
            } else if looped {
                edges[n - 1]
            } else {
                0
            };
            let outgoing = if f < n {
                edges[f]
            } else if looped {
                edges[0]
            } else {
                0
            };
            let key = if outgoing != 0 { outgoing } else { incoming };
            let row = &mut data[base(f)..][..ROW];
            let obs = Sample::read(row);
            let point = obs.point(key);
            let prev = if incoming != 0 {
                obs.point(incoming)
            } else {
                point
            };
            point.store(&mut row[9..]);
            row[12] = f64::from(key != 0);
            prev.store(&mut row[13..]);
            row[16] = if surface {
                floor + (point.1 - prev.1) * 0.5
            } else {
                point.1
            };
            row[17] = f64::from(key);
        }
    }
    Ok(())
}
