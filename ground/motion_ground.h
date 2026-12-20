#ifndef MOTION_GROUND_H
#define MOTION_GROUND_H
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
/* Thread-local, borrowed slab. Never free; see ABI.md for layout/lifetime. */
uint32_t mg_version(void);
double *mg_buffer(uint32_t frames, uint32_t chains);
uint32_t mg_detect(uint32_t frames, uint32_t chains, uint32_t looped, double hz, double floor_y);
uint32_t mg_solve(uint32_t frames, uint32_t chains, uint32_t looped,
                  uint32_t mode, uint32_t blend_frames, double max_root, double max_limb);
/* 0: conservative estimate; 8: also allow stylized strokes (continuous).
   16: steady turn with lateral pivot offset in metres (vx, vz=0).
   1/3: explicit velocity (continuous/loop); 4/6: explicit
   displacement path (continuous/loop), X/Z in 18,19 of chain 0 per frame.
   Status 5 = insufficient evidence, slab unchanged. */
uint32_t mg_solve_walk(uint32_t frames, uint32_t chains, uint32_t flags,
                       uint32_t mode, uint32_t blend_frames, double max_root, double max_limb,
                       double hz, double vx, double vz);
#ifdef __cplusplus
}
#endif
#endif
