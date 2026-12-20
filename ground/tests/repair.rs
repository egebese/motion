use motion_ground::{Error, Options, ROW, mg_buffer, mg_solve, mg_version, solve};
fn options(n: usize) -> Options {
    Options {
        frames: n,
        chains: 1,
        looped: false,
        mode: 1,
        blend: 2,
        max_root: 0.03,
        max_limb: 0.12,
    }
}
fn leg(i: f64, stance: bool) -> [f64; ROW] {
    let mut r = [0.; ROW];
    let z = i * 0.005;
    r[..17].copy_from_slice(&[
        0.,
        0.9,
        z,
        0.,
        0.5,
        z + 0.12,
        0.,
        0.1,
        z,
        0.,
        0.,
        z - 0.07,
        if stance { 1. } else { 0. },
        0.,
        0.,
        z - 0.07,
        0.,
    ]);
    r
}
fn distance(row: &[f64], i: usize, j: usize) -> f64 {
    (0..3)
        .map(|k| (row[i + k] - row[j + k]).powi(2))
        .sum::<f64>()
        .sqrt()
}
#[test]
fn holds_distal_point_not_ankle_and_does_not_stretch() {
    let mut data: Vec<_> = (0..9).flat_map(|i| leg(i as f64, true)).collect();
    for (i, p) in data.as_chunks_mut::<ROW>().0.iter_mut().enumerate() {
        p[9] = i as f64 * 0.004;
        p[13] = p[9];
        if i >= 4 {
            p[11] += 0.22;
        }
        if i > 4 {
            p[15] += 0.22;
        }
    }
    solve(&mut data, options(9)).unwrap();
    for (i, p) in data.as_chunks::<ROW>().0.iter().enumerate() {
        assert!((p[25] - 0.02).abs() < 1e-10);
        assert!((p[23] + i as f64 * 0.004 - 0.016).abs() < 1e-10);
        assert!((distance(p, 20, 23) - distance(p, 3, 6)).abs() < 1e-10);
        let upper = (0..3)
            .map(|j| (p[j] + p[j + 17] - p[j + 20]).powi(2))
            .sum::<f64>()
            .sqrt();
        assert!((upper - distance(p, 0, 3)).abs() < 1e-10);
        assert!(p[29] < 1e-10);
    }
}
#[test]
fn wrapping_step_observes_next_lap_travel_and_preserves_free_middle() {
    let mut data: Vec<_> = (0..=12)
        .flat_map(|i| leg(i as f64, !(3..10).contains(&i)))
        .collect();
    let mut opt = options(13);
    opt.looped = true;
    solve(&mut data, opt).unwrap();
    assert!((data[25] + 0.06 - data[10 * ROW + 25]).abs() < 1e-10);
    assert!((data[12 * ROW + 25] - data[25] - 0.06).abs() < 1e-10);
    assert_eq!(data[6 * ROW + 30], 0.);
    data[12 * ROW + 12] = 0.;
    assert_eq!(solve(&mut data, opt), Err(Error::Loop));
}
#[test]
fn free_leg_crosses_the_loop_seam_without_losing_length_or_duplicating_travel() {
    // At 60 Hz a 30 cm stride. One swing and one stance cross the cut.
    let mut opt = options(61);
    opt.looped = true;
    opt.chains = 2;
    opt.blend = 6;
    let mut data = Vec::new();
    for f in 0..=60 {
        for c in 0..2 {
            let phase = (f + 30 * c) % 60;
            let mut r = leg(f as f64, (12..=48).contains(&phase));
            r[16] = r[10];
            data.extend(r);
        }
    }
    solve(&mut data, opt).unwrap();
    let at = |f: usize, c: usize| &data[(f * 2 + c) * ROW..][..ROW];
    for c in 0..2 {
        let start = at(0, c);
        let end = at(60, c);
        assert!(start[30] > 0.);
        for k in [20, 23] {
            assert!((end[k + 2] - start[k + 2] - 0.3).abs() < 1e-10);
            assert!((end[k + 1] - start[k + 1]).abs() < 1e-10);
        }
    }
    for p in data.as_chunks::<ROW>().0 {
        assert!((distance(p, 20, 23) - distance(p, 3, 6)).abs() < 1e-10);
        let length = |a: usize, b: usize| {
            (0..3)
                .map(|k| (p[a + k] - p[b + k] - p[17 + k]).powi(2))
                .sum::<f64>()
                .sqrt()
        };
        assert!((length(20, 0) - distance(p, 0, 3)).abs() < 1e-10);
        assert!(length(23, 6) <= opt.max_limb + 1e-10);
    }
    assert!((at(54, 1)[25] - at(6, 1)[25] - 0.3).abs() < 1e-8);
}

#[test]
fn impossible_support_does_not_fake_a_lock_or_stretch() {
    let mut data: Vec<_> = [leg(0., true), leg(240., true)].concat();
    let mut opt = options(2);
    opt.max_root = 0.;
    opt.max_limb = 0.1;
    solve(&mut data, opt).unwrap();
    for p in data.as_chunks::<ROW>().0 {
        assert!(p[29] > 0.49 && p[31] == 1.);
        assert!((distance(p, 20, 23) - distance(p, 3, 6)).abs() < 1e-10);
    }
}
#[test]
fn fully_extended_knee_stays_on_the_hip_to_ankle_segment() {
    // All targets exceed reach. Vary direction so the norm of the
    // projected target rounds on either side of the reach boundary.
    let mut opt = options(2);
    opt.max_root = 0.;
    opt.max_limb = 0.4;
    for i in 0..24 {
        let mut data = [leg(0., true), leg(0., true)].concat();
        data[ROW + 13] = 0.55;
        data[ROW + 15] += i as f64 * 0.01;
        solve(&mut data, opt).unwrap();
        for p in data.as_chunks::<ROW>().0 {
            let ratio = distance(p, 0, 3) / (distance(p, 0, 3) + distance(p, 3, 6));
            for j in 0..3 {
                let on_axis = p[j] + ratio * (p[23 + j] - p[j]);
                assert!((p[20 + j] - on_axis).abs() < 1e-13);
            }
        }
    }
}

#[test]
fn rejects_invalid_inputs_and_unsupported_cycles() {
    let mut data = [leg(0., true), leg(1., true)].concat();
    let mut opt = options(2);
    opt.looped = true;
    assert_eq!(solve(&mut data, opt), Err(Error::Loop));
    data[16] = f64::NAN;
    assert_eq!(solve(&mut data, opt), Err(Error::Sample));
    assert_eq!(solve(&mut data[1..], opt), Err(Error::Size));
    assert_eq!(mg_version(), 1);
    assert!(mg_buffer(u32::MAX, 1).is_null());
    assert!(!mg_buffer(8, 1).is_null());
    assert_eq!(mg_solve(4, 2, 0, 1, 1, 0., 0.), 3);
    assert_eq!(mg_solve(8, 1, 0, 1, 1, f64::INFINITY, 0.), 1);
}
