use motion_ground::{Error, Options, ROW, detect, solve};

fn path(heights: &[f64]) -> Vec<f64> {
    let mut rows = vec![0.; heights.len() * ROW];
    for (i, row) in rows.as_chunks_mut::<ROW>().0.iter_mut().enumerate() {
        let z = i as f64 * 0.002;
        let h = heights[i];
        row[..17].copy_from_slice(&[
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
            h,
            z - 0.06,
            f64::NAN,
            0.,
            h,
            z + 0.14,
            0.,
        ]);
    }
    rows
}

#[test]
fn brief_touches_and_airborne_limbs_are_not_pinned() {
    let mut heights = [0.15; 50];
    heights[8..10].fill(0.);
    heights[18..30].fill(0.);
    let mut rows = path(&heights);
    detect(&mut rows, 50, 1, false, 60., 0.).unwrap();
    for (i, row) in rows.as_chunks::<ROW>().0.iter().enumerate() {
        assert_eq!(row[12], f64::from((18..30).contains(&i)));
    }
}

#[test]
fn a_buried_joint_is_not_a_ground_plane() {
    for (floor, expected) in [(0., 0.), (-0.08, 1.)] {
        let mut rows = path(&[-0.06; 20]);
        for row in rows.as_chunks_mut::<ROW>().0 {
            row.copy_within(9..12, 13);
            row[16] = 1.;
        }
        detect(&mut rows, 20, 1, false, 60., floor).unwrap();
        for row in rows.as_chunks::<ROW>().0 {
            assert_eq!(row[12], expected);
        }
    }
}

#[test]
fn travelling_seam_and_perpetual_drift_are_distinct() {
    let mut heights = [0.15; 21];
    heights[18..].fill(0.);
    heights[..3].fill(0.);
    let mut rows = path(&heights);
    detect(&mut rows, 21, 1, true, 60., 0.).unwrap();
    assert_eq!(rows[12], 1.);
    assert_eq!(rows[20 * ROW + 12], 1.);
    let opts = Options {
        frames: 21,
        chains: 1,
        looped: true,
        mode: 1,
        blend: 2,
        max_root: 0.06,
        max_limb: 0.2,
    };
    solve(&mut rows, opts).unwrap();
    assert!((rows[18 * ROW + 25] - rows[2 * ROW + 25] - 0.04).abs() < 1e-8);
    let mut drift = path(&[0.; 21]);
    detect(&mut drift, 21, 1, true, 60., 0.).unwrap();
    solve(&mut drift, opts).unwrap();
    for row in drift.as_chunks::<ROW>().0 {
        assert_eq!(row[12], 0.);
        assert_eq!(row[25], row[8]);
    }
}

#[test]
fn rollover_closes_the_first_pivot_in_the_new_pose() {
    let mut rows = path(&[0.; 15]);
    for (i, row) in rows.as_chunks_mut::<ROW>().0.iter_mut().enumerate() {
        if i < 7 {
            row[14] = 0.04;
        }
        if i > 7 {
            row[10] = 0.04;
        }
    }
    detect(&mut rows, 15, 1, false, 60., 0.).unwrap();
    let transition = &rows[7 * ROW..];
    assert_eq!(transition[17], 2.);
    assert!((transition[15] + 0.046).abs() < 1e-10);
    assert!((transition[11] - 0.154).abs() < 1e-10);
}

#[test]
fn rejected_edge_at_rollover_does_not_add_a_foot_length_of_slip() {
    let mut rows = path(&[0.; 16]);
    for (i, row) in rows.as_chunks_mut::<ROW>().0.iter_mut().enumerate() {
        // Both candidate markers cross the floor band between frames 7
        // and 8. Each frame has support, but neither endpoint spans both.
        if i < 8 {
            row[14] = 0.03;
        } else {
            row[10] = 0.03;
        }
    }
    detect(&mut rows, 16, 1, false, 60., 0.).unwrap();
    let opts = Options {
        frames: 16,
        chains: 1,
        looped: false,
        mode: 1,
        blend: 2,
        max_root: 0.06,
        max_limb: 0.2,
    };
    solve(&mut rows, opts).unwrap();
    for row in rows.as_chunks::<ROW>().0 {
        assert_eq!(row[12], 1.);
        assert!((row[25] - rows[25]).abs() < 1e-8);
    }
}

#[test]
fn malformed_observations_do_not_partly_overwrite_the_slab() {
    let mut rows = path(&[0.; 8]);
    rows[7 * ROW + 16] = 1.;
    assert_eq!(detect(&mut rows, 8, 1, false, 60., 0.), Err(Error::Sample));
    assert!(rows[12].is_nan());
    assert_eq!(detect(&mut rows, 8, 1, false, 0., 0.), Err(Error::Options));
    assert_eq!(detect(&mut rows, 8, 2, false, 60., 0.), Err(Error::Size));
}
