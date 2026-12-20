//! Motion Ground: repair a sampled articulated pose stream before playback.
//! No scene API or host allocation crosses the numeric kernel boundary.
#![deny(unsafe_op_in_unsafe_fn)]
mod detect;
pub use detect::detect;
mod geometry;
mod plant;
mod walk;
pub use plant::{solve, solve_delta, solve_expressive, solve_path, solve_turn, solve_walk};
use std::cell::RefCell;

/// Frame-major channel width. See the included ABI specification.
pub const ROW: usize = 32;

/// Motion and edit bounds. Distances are in metres, not scaled model units.
#[derive(Debug, Clone, Copy)]
pub struct Options {
    /// Number of sampled frames, including a repeated endpoint on loops.
    pub frames: usize,
    /// Number of limbs per frame, fixed over the take.
    pub chains: usize,
    /// Set only when the end pose agrees with the start modulo travel.
    pub looped: bool,
    /// 0: common root, 1: smooth root plus two-link IK, 2: two-link IK only.
    pub mode: u32,
    /// Number of samples to blend an edit into the swing phase.
    pub blend: usize,
    /// Maximum Euclidean displacement of the visual origin.
    pub max_root: f64,
    /// Maximum additional displacement requested relative to that origin.
    pub max_limb: f64,
}
impl Options {
    fn valid(self) -> bool {
        valid_shape(self.frames, self.chains)
            && self.mode <= 2
            && self.blend <= 120
            && (0.0..=1.0).contains(&self.max_root)
            && (0.0..=2.0).contains(&self.max_limb)
    }
}
fn valid_shape(frames: usize, chains: usize) -> bool {
    (2..=8192).contains(&frames) && (1..=8).contains(&chains)
}

/// Checked errors also returned as numeric ABI statuses. Reach limitations
/// are represented by measured per-frame residuals, not an input error.
#[derive(Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum Error {
    /// Invalid edit budget or shape.
    Options = 1,
    /// Non-finite observation, degenerate segment or malformed mask.
    Sample = 2,
    /// The caller did not prepare a matching slab.
    Size = 3,
    /// Inconsistent cyclic support.
    Loop = 4,
    /// Too little consistent bilateral support to estimate walking drift.
    Evidence = 5,
}

thread_local! { static SLAB:RefCell<(usize,Vec<f64>)>=const {RefCell::new((0,Vec::new()))}; }

/// Current wire version. Export symbols prefixed `mg_` belong to this library.
#[unsafe(no_mangle)]
pub extern "C" fn mg_version() -> u32 {
    1
}

/// Borrow the input/output buffer on this thread. Foreign callers must not
/// write beyond `frames * chains * ROW` doubles or retain a stale pointer.
#[unsafe(no_mangle)]
pub extern "C" fn mg_buffer(frames: u32, chains: u32) -> *mut f64 {
    let (n, c) = (frames as usize, chains as usize);
    if !valid_shape(n, c) {
        return core::ptr::null_mut();
    }
    SLAB.with_borrow_mut(|(width, v)| {
        *width = c;
        v.resize(n * c * ROW, 0.);
        v.as_mut_ptr()
    })
}

/// Infer supports from candidate markers on this thread's observation slab.
/// The resulting slab can be passed directly to mg_solve without copying.
#[unsafe(no_mangle)]
pub extern "C" fn mg_detect(frames: u32, chains: u32, looped: u32, hz: f64, floor: f64) -> u32 {
    if looped > 1 {
        return Error::Options as u32;
    }
    SLAB.with_borrow_mut(|(width, data)| {
        if *width != chains as usize {
            return Error::Size as u32;
        }
        match detect(data, frames as usize, *width, looped == 1, hz, floor) {
            Ok(()) => 0,
            Err(e) => e as u32,
        }
    })
}

/// Solve the slab prepared by `mg_buffer` on the same thread. Success = 0.
#[unsafe(no_mangle)]
pub extern "C" fn mg_solve(
    frames: u32,
    chains: u32,
    looped: u32,
    mode: u32,
    blend_frames: u32,
    max_root: f64,
    max_limb: f64,
) -> u32 {
    if looped > 1 {
        return Error::Options as u32;
    }
    solve_slab(
        Options {
            frames: frames as usize,
            chains: chains as usize,
            looped: looped == 1,
            mode,
            blend: blend_frames as usize,
            max_root,
            max_limb,
        },
        solve,
    )
}

/// Estimate drift (0), compensate a velocity (bit 0) or a sampled path
/// (bit 2). Bit 1 indicates a loop, supported with a known change only.
/// Flag 8 enables the additional whole-stroke model on a continuous take.
/// Flag 16 estimates on a steady arc with signed pivot offset in vx.
#[unsafe(no_mangle)]
pub extern "C" fn mg_solve_walk(
    frames: u32,
    chains: u32,
    flags: u32,
    mode: u32,
    blend_frames: u32,
    max_root: f64,
    max_limb: f64,
    hz: f64,
    vx: f64,
    vz: f64,
) -> u32 {
    if !matches!(flags, 0 | 1 | 3 | 4 | 6 | 8 | 16) || (flags == 16 && vz != 0.) {
        return Error::Options as u32;
    }
    solve_slab(
        Options {
            frames: frames as usize,
            chains: chains as usize,
            looped: flags & 2 != 0,
            mode,
            blend: blend_frames as usize,
            max_root,
            max_limb,
        },
        |data, opt| {
            if flags == 16 {
                solve_turn(data, opt, hz, vx)
            } else if flags == 8 {
                solve_expressive(data, opt, hz)
            } else if flags == 0 {
                solve_walk(data, opt, hz)
            } else if flags & 4 != 0 {
                solve_path(data, opt, hz)
            } else {
                solve_delta(data, opt, hz, [vx, vz])
            }
        },
    )
}

fn solve_slab(opt: Options, run: impl FnOnce(&mut [f64], Options) -> Result<(), Error>) -> u32 {
    if !opt.valid() {
        return Error::Options as u32;
    }
    SLAB.with_borrow_mut(|(width, data)| {
        if *width != opt.chains {
            return Error::Size as u32;
        }
        match run(data, opt) {
            Ok(()) => 0,
            Err(e) => e as u32,
        }
    })
}
