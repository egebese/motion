//! Small world-space primitives. All host adapters use the same metre basis.
#![forbid(unsafe_code)]
use core::ops::{Add, Mul, Sub};

#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct V(pub f64, pub f64, pub f64);
impl Add for V {
    type Output = Self;
    fn add(self, b: Self) -> Self {
        Self(self.0 + b.0, self.1 + b.1, self.2 + b.2)
    }
}
impl Sub for V {
    type Output = Self;
    fn sub(self, b: Self) -> Self {
        Self(self.0 - b.0, self.1 - b.1, self.2 - b.2)
    }
}
impl Mul<f64> for V {
    type Output = Self;
    fn mul(self, s: f64) -> Self {
        Self(self.0 * s, self.1 * s, self.2 * s)
    }
}
impl V {
    pub const ZERO: Self = Self(0., 0., 0.);
    pub fn from(p: &[f64]) -> Self {
        Self(p[0], p[1], p[2])
    }
    pub fn store(self, p: &mut [f64]) {
        p[..3].copy_from_slice(&[self.0, self.1, self.2]);
    }
    pub fn dot(self, b: Self) -> f64 {
        self.0 * b.0 + self.1 * b.1 + self.2 * b.2
    }
    pub fn length(self) -> f64 {
        self.dot(self).sqrt()
    }
    pub fn cap(self, r: f64) -> Self {
        if self.dot(self) > r * r {
            self * (r / self.length())
        } else {
            self
        }
    }
    pub(crate) fn unit(self, fallback: Self) -> Self {
        let d = self.length();
        if d > 1e-10 { self * (1. / d) } else { fallback }
    }
    fn across(self, n: Self) -> Self {
        self - n * self.dot(n)
    }
    fn perpendicular(self) -> Self {
        let axis = if self.1.abs() < 0.8 {
            Self(0., 1., 0.)
        } else {
            Self(0., 0., 1.)
        };
        axis.across(self).unit(Self(1., 0., 0.))
    }
}

/// The root translates all three joints; the IK stage can additionally move
/// the end effector and bend the knee/elbow but cannot scale a segment.
#[derive(Clone, Copy)]
pub(crate) struct Limb {
    pub a: V,
    pub b: V,
    pub c: V,
    pub upper: f64,
    pub lower: f64,
}
impl Limb {
    pub fn read(row: &[f64]) -> Option<Self> {
        let a = V::from(row);
        let b = V::from(&row[3..]);
        let c = V::from(&row[6..]);
        let upper = (b - a).length();
        let lower = (c - b).length();
        (upper > 1e-6 && lower > 1e-6).then_some(Self {
            a,
            b,
            c,
            upper,
            lower,
        })
    }
    pub fn reach(self) -> f64 {
        self.upper + self.lower
    }
    fn axis(self) -> V {
        (self.c - self.a).unit((self.b - self.a).unit(V(0., -1., 0.)))
    }
    // The annular reach set is measured about the translated hip. The outer
    // projection is convex; inner projections are a local repair only.
    pub fn project(self, v: V) -> V {
        let d = v.length();
        let min = (self.upper - self.lower).abs().max(1e-8);
        let max = self.reach();
        if d < min {
            v.unit(self.axis()) * min
        } else if d > max {
            v * (max / d)
        } else {
            v
        }
    }
    pub fn repair(self, root: V, edit: V) -> (V, V) {
        self.guided(root, edit, V::ZERO)
    }
    pub fn pole(self) -> V {
        (self.b - self.a).across(self.axis())
    }
    pub fn guided(self, root: V, edit: V, guide: V) -> (V, V) {
        if edit.dot(edit) < 1e-24 {
            return (self.b + root, self.c + root);
        }
        let a = self.a + root;
        let target = self.project(self.c - self.a + edit);
        let d = target.length();
        let dir = target * (1. / d);
        // At the outer reach boundary the joint is collinear. Recomputing
        // height by subtraction here magnifies a one-ULP projection error
        // into a spurious bend of order sqrt(epsilon) on different hosts.
        let reach = self.reach();
        if reach - d <= 8. * f64::EPSILON * reach {
            return (a + dir * self.upper, a + target);
        }
        let along = (self.upper * self.upper - self.lower * self.lower + d * d) / (2. * d);
        let height = (self.upper * self.upper - along * along).max(0.).sqrt();
        // Project the original bend, not the original knee position: near full
        // extension the latter flips side after a small change of foot target.
        let raw = self.pole().across(dir);
        let extra = if guide.dot(guide) > 0. {
            guide.across(dir).unit(V::ZERO) * (height - raw.length()).max(0.)
        } else {
            V::ZERO
        };
        let pole = (raw + extra).unit(dir.perpendicular());
        (a + dir * along + pole * height, a + target)
    }
}
