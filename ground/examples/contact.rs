//! A planted shoe dragged forward by a game controller, in metres.
use motion_ground::{Error, Options, ROW, solve};

fn main() -> Result<(), Error> {
    let opt = Options {
        frames: 31,
        chains: 1,
        looped: false,
        mode: 1,
        blend: 6,
        max_root: 0.03,
        max_limb: 0.12,
    };
    let mut poses = vec![0.0; opt.frames * ROW];
    for (frame, row) in poses.as_chunks_mut::<ROW>().0.iter_mut().enumerate() {
        let z = 0.002 * frame as f64;
        row[..9].copy_from_slice(&[0., 0.9, z, 0., 0.5, z + 0.12, 0., 0.1, z]);
        let sole = [0., 0., z + 0.08];
        row[9..12].copy_from_slice(&sole);
        row[12] = 1.; // authored contact; no pivot transfer
        row[13..16].copy_from_slice(&sole);
    }
    solve(&mut poses, opt)?;
    let mut low = f64::INFINITY;
    let mut high = f64::NEG_INFINITY;
    for row in poses.as_chunks::<ROW>().0 {
        // Output ankle already includes the body correction. The foot keeps
        // its world orientation, so the sole offset stays +8 cm along Z.
        let z = row[25] + 0.08;
        low = low.min(z);
        high = high.max(z);
    }
    let before = poses[(opt.frames - 1) * ROW + 11] - poses[11];
    println!(
        "Sole travel along Z: {:.2} -> {:.2} mm",
        before * 1e3,
        (high - low) * 1e3
    );
    assert!(high - low < 0.001);
    Ok(())
}
