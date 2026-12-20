//! Benchmark the same 73-by-2 fixture as the browser, excluding I/O.
use motion_ground::{Options, ROW, solve};
use std::hint::black_box;
use std::io::{self, Read};
use std::time::Instant;
fn main() {
    let mut bytes = vec![];
    io::stdin().read_to_end(&mut bytes).unwrap();
    let mut slab: Vec<f64> = bytes
        .as_chunks::<8>()
        .0
        .iter()
        .map(|x| f64::from_le_bytes(*x))
        .collect();
    let opt = Options {
        frames: 73,
        chains: 2,
        looped: true,
        mode: 1,
        blend: 7,
        max_root: 0.055,
        max_limb: 0.16,
    };
    assert_eq!(slab.len(), opt.frames * opt.chains * ROW);
    for _ in 0..40 {
        solve(black_box(&mut slab), opt).unwrap();
    }
    let mut ns = [0_u128; 41];
    for t in &mut ns {
        let start = Instant::now();
        for _ in 0..32 {
            solve(black_box(&mut slab), opt).unwrap();
        }
        *t = start.elapsed().as_nanos() / 32;
    }
    ns.sort_unstable();
    println!("{ns:?}");
}
