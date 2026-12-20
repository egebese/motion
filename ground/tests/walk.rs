use motion_ground::{Error, Options, ROW, solve_expressive, solve_path, solve_walk};

// Four independent stances per leg. A heel strike moves the observed marker
// even at zero drift. Input below is a labelled slab, not force-test data.
fn walk(left: f64, right: f64) -> (Vec<f64>, Options) {
    let opt = Options {
        frames: 360,
        chains: 2,
        looped: false,
        mode: 1,
        blend: 6,
        max_root: 0.055,
        max_limb: 0.16,
    };
    let mut rows = vec![0.; opt.frames * opt.chains * ROW];
    for (i, row) in rows.as_chunks_mut::<ROW>().0.iter_mut().enumerate() {
        let t = (i / 2) as f64 / 100.;
        let side = i % 2;
        let s = ((i / 2 + side * 40) % 80) as f64;
        let speed = [left, right][side];
        let z = (0.8 + speed) * t;
        let ankle = z - 0.008 * (s - 20.);
        let y = if s > 40. { 0.1 } else { 0. };
        let roll = (1. - 0.15 * s).max(0.) * 0.02;
        let toe = ankle + 0.1 + roll;
        row[..17].copy_from_slice(&[
            0.,
            0.87,
            z,
            0.,
            0.49,
            z + 0.12,
            0.,
            0.09 + y,
            ankle,
            0.,
            0.03 + y + roll,
            toe,
            f64::from(s <= 40.),
            0.,
            0.03 + y + roll,
            toe,
            0.03 + y + roll,
        ]);
    }
    (rows, opt)
}

#[test]
fn signed_drift_is_removed_without_deleting_strike_motion() {
    for speed in [0., 0.13, -0.09] {
        let (mut rows, opt) = walk(speed, speed);
        solve_walk(&mut rows, opt, 100.).unwrap();
        let marker = |f: usize| {
            let r = &rows[f * 2 * ROW..];
            r[11] + r[25] - r[8]
        };
        assert!((marker(80) - marker(100) - 0.02).abs() < 1e-8);
        assert!((marker(120) - marker(100)).abs() < 1e-8);
        for p in rows.as_chunks::<ROW>().0 {
            assert!((p[24] - p[7]).abs() < 1e-8);
            assert!(p[19].abs() <= opt.max_root + 1e-8);
        }
    }
}

#[test]
fn mirror_sway_and_short_impulses_do_not_bias_a_rolling_step() {
    // Within each foot strike, the marker wanders laterally then returns.
    // These fast intervals dominate a pointwise velocity estimate, but
    // are not an error in the carrier. Repeat at an oblique world heading.
    let (mut rows, opt) = walk(0.13, 0.13);
    for (i, row) in rows.as_chunks_mut::<ROW>().0.iter_mut().enumerate() {
        let s = ((i / 2 + i % 2 * 40) % 80) as f64;
        let x = if i % 2 == 0 { 0.01 } else { -0.01 };
        let sway = x * (1. - ((s - 18.) / 10.).abs()).max(0.);
        row[9] += sway;
        row[13] += sway;
        for j in [0, 3, 6, 9, 13] {
            let (x, z) = (row[j], row[j + 2]);
            row[j] = 0.8 * x + 0.6 * z;
            row[j + 2] = 0.8 * z - 0.6 * x;
        }
    }
    solve_walk(&mut rows, opt, 100.).unwrap();
    let at = |i: usize| &rows[i * 2 * ROW..];
    let x = |f| at(f)[9] + at(f)[23] - at(f)[6];
    let z = |f| at(f)[11] + at(f)[25] - at(f)[8];
    assert!((x(98) - x(108) - 0.008).abs() < 1e-8);
    assert!((z(98) - z(108) + 0.006).abs() < 1e-8);
}

#[test]
fn asymmetric_rates_are_not_a_license_to_remove_lateral_sway() {
    // Equal forward rates with opposed lateral velocities above the
    // old bilateral threshold. The correction must only be longitudinal.
    let (mut rows, opt) = walk(0.13, 0.13);
    for (i, p) in rows.as_chunks_mut::<ROW>().0.iter_mut().enumerate() {
        let phase = (i / 2 + i % 2 * 40) % 80;
        let x = (phase as f64 - 20.) * if i % 2 == 0 { 0.0004 } else { -0.0004 };
        p[9] += x;
        p[13] += x;
    }
    solve_walk(&mut rows, opt, 100.).unwrap();
    let at = |i: usize| &rows[i * 2 * ROW..];
    let x = |f| at(f)[9] + at(f)[23] - at(f)[6];
    let z = |f| at(f)[11] + at(f)[25] - at(f)[8];
    assert!((x(120) - x(90) - 0.012).abs() < 1e-8);
    assert!((z(120) - z(90)).abs() < 1e-8);
}

#[test]
fn cropped_swing_still_reaches_the_approaching_heel_before_toe_support() {
    let (mut rows, mut opt) = walk(0.2, 0.2);
    // Start 14 frames before left support, with no preceding lift-off.
    rows.drain(..66 * 2 * ROW);
    opt.frames -= 66;
    solve_walk(&mut rows, opt, 100.).unwrap();
    let edit = |i: usize| {
        let r = &rows[i * 2 * ROW..];
        assert_eq!(r[12], f64::from(i >= 14));
        r[25] - r[8]
    };
    assert!((edit(5) - edit(16) - 0.022).abs() < 1e-8);
}

#[test]
fn rigid_arch_needs_opposing_steps_and_keeps_the_authored_sweep() {
    let (mut original, opt) = walk(0.13, 0.13);
    for (i, p) in original.as_chunks_mut::<ROW>().0.iter_mut().enumerate() {
        let phase = (i / 2 + i % 2 * 40) % 80;
        if phase > 40 {
            continue;
        }
        let u = phase as f64 / 40.;
        let lift = 0.05 * (2. * u - 1.).powi(2);
        let x = (u - 0.5) * if i % 2 == 0 { 0.04 } else { -0.04 };
        let z = p[8] + 0.03 * (std::f64::consts::TAU * u).sin();
        p[6..12].copy_from_slice(&[x, 0.09 + lift, z, x, 0.03 + lift, z + 0.1]);
        p.copy_within(9..12, 13);
        p[16] = p[10];
    }
    let mut solved = original.clone();
    assert_eq!(solve_walk(&mut solved, opt, 100.), Err(Error::Evidence));
    solve_expressive(&mut solved, opt, 100.).unwrap();
    let at = |i: usize| &solved[i * 2 * ROW..];
    assert!((at(90)[25] - at(110)[25] - 0.06).abs() < 1e-8);
    assert!((at(90)[23] - at(110)[23] + 0.02).abs() < 1e-8);
    // A real common side slide cannot be explained as mirrored styling.
    for p in original
        .as_chunks_mut::<ROW>()
        .0
        .iter_mut()
        .skip(1)
        .step_by(2)
    {
        for j in [6, 9, 13] {
            p[j] = -p[j];
        }
    }
    assert_eq!(
        solve_expressive(&mut original, opt, 100.),
        Err(Error::Evidence)
    );
}

#[test]
fn truncated_supports_cannot_substitute_for_two_complete_cycles() {
    let (mut rows, mut opt) = walk(0.1, 0.1);
    opt.frames = 160;
    rows.truncate(opt.frames * opt.chains * ROW);
    let initial = rows.clone();
    assert_eq!(solve_walk(&mut rows, opt, 100.), Err(Error::Evidence));
    assert_eq!(initial, rows);
}

#[test]
fn sampled_path_keeps_the_rocker_and_tracks_a_turn_across_the_seam() {
    let (mut rows, mut opt) = walk(0., 0.);
    opt.looped = true;
    opt.frames = 81;
    rows.truncate(opt.frames * 2 * ROW);
    for f in 0..=80 {
        let t = f as f64 / 80.;
        let x = 0.02 * (t * std::f64::consts::TAU).sin();
        let z = 0.08 * t;
        let base = f * 2 * ROW;
        rows[base + 18] = x;
        rows[base + 19] = z;
        for i in [base, base + ROW] {
            for j in [0, 3, 6, 9, 13] {
                rows[i + j] += x;
                rows[i + j + 2] += z;
            }
        }
    }
    // Move the seam into the middle of the right support by shifting
    // both labels and the observed unwrapped path together.
    let mut shifted = rows.clone();
    for f in 0..=80 {
        let source = (f + 60) % 80;
        let dst = &mut shifted[f * 2 * ROW..(f + 1) * 2 * ROW];
        dst.copy_from_slice(&rows[source * 2 * ROW..(source + 1) * 2 * ROW]);
        if f >= 20 {
            dst[19] += 0.08;
            for limb in dst.as_chunks_mut::<ROW>().0 {
                for j in [2, 5, 8, 11, 15] {
                    limb[j] += 0.72;
                }
            }
        }
    }
    solve_path(&mut shifted, opt, 100.).unwrap();
    let foot = |f: usize| &shifted[(2 * f + 1) * ROW..];
    for f in (60..=80).chain(0..=20) {
        let r = foot(f);
        let x = r[9] + r[23] - r[6];
        let z = r[11] + r[25] - r[8];
        let roll = (1. - 0.15 * ((f + 20) % 80) as f64).max(0.) * 0.02;
        assert!((x - foot(0)[9] - foot(0)[23] + foot(0)[6]).abs() < 1e-8);
        assert!(
            (z - foot(0)[11] - foot(0)[25] + foot(0)[8] - roll - if f >= 60 { 0.72 } else { 0. })
                .abs()
                < 1e-8
        );
    }
    rows[2 * ROW + 18] = f64::INFINITY;
    assert_eq!(solve_path(&mut rows, opt, 100.), Err(Error::Sample));
}

#[test]
fn unsupported_walk_leaves_the_slab_available_for_another_policy() {
    let (mut rows, mut opt) = walk(0.13, -0.1);
    let initial = rows.clone();
    assert_eq!(solve_walk(&mut rows, opt, 100.), Err(Error::Evidence));
    assert_eq!(solve_walk(&mut rows, opt, f64::NAN), Err(Error::Options));
    opt.looped = true;
    assert_eq!(solve_walk(&mut rows, opt, 100.), Err(Error::Options));
    assert_eq!(initial, rows);
}
