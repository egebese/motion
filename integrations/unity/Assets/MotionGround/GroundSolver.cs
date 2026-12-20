using System;
using System.Runtime.InteropServices;
using UnityEngine;

namespace MotionGround
{
    public static class GroundSolver
    {
        public const int Stride = 32;
        public enum Mode : uint { RootOnly, RootAndIK, IKOnly }

        [DllImport("motion_ground", CallingConvention = CallingConvention.Cdecl)]
        static extern uint mg_version();

        [DllImport("motion_ground", CallingConvention = CallingConvention.Cdecl)]
        static extern IntPtr mg_buffer(uint frames, uint chains);

        [DllImport("motion_ground", CallingConvention = CallingConvention.Cdecl)]
        static extern uint mg_detect(uint frames, uint chains, uint looped, double hz, double floor);

        [DllImport("motion_ground", CallingConvention = CallingConvention.Cdecl)]
        static extern uint mg_solve(uint frames, uint chains, uint looped, Mode mode,
            uint blendFrames, double maxRoot, double maxLimb);

        [DllImport("motion_ground", CallingConvention = CallingConvention.Cdecl)]
        static extern uint mg_solve_walk(uint frames, uint chains, uint flags, Mode mode,
            uint blendFrames, double maxRoot, double maxLimb, double hz, double vx, double vz);

        // Slab ownership stays with Rust. Do not retain its thread-local pointer across solves.
        public static void Solve(double[] rows, int chains, bool looped, Mode mode,
            int blendFrames, double maxRoot, double maxLimb, double? detectHz = null, double floor = 0,
            bool preserveRoll = false, (double x, double z)? velocityDelta = null, double[] pathDelta = null,
            double? pivotOffset = null)
        {
            if (chains < 1 || chains > 8 || rows.Length % (chains * Stride) != 0)
                throw new ArgumentException("Expected complete frames of 1–8 interleaved chains.");
            if (mg_version() != 1) throw new NotSupportedException("Expected Motion Ground ABI 1.");
            uint frames = (uint)(rows.Length / (chains * Stride));
            IntPtr slab = mg_buffer(frames, (uint)chains);
            if (slab == IntPtr.Zero) throw new ArgumentException("Expected 2–8192 frames.");
            Marshal.Copy(rows, 0, slab, rows.Length);
            if (detectHz.HasValue)
            {
                uint detection = mg_detect(frames, (uint)chains, looped ? 1u : 0u, detectHz.Value, floor);
                if (detection != 0) throw new InvalidOperationException($"mg_detect failed: ABI status {detection}");
            }
            uint status;
            if (preserveRoll || velocityDelta.HasValue || pathDelta != null || pivotOffset.HasValue)
            {
                if (pivotOffset.HasValue && (velocityDelta.HasValue || pathDelta != null))
                    throw new ArgumentException("Expected pivotOffset without other travel hints.");
                if (!detectHz.HasValue || (looped && !velocityDelta.HasValue && pathDelta == null))
                    throw new ArgumentException("Roll repair needs detectHz and an explicit change on loops.");
                uint flags = velocityDelta.HasValue ? (looped ? 3u : 1u) : pivotOffset.HasValue ? 16u : 8u;
                if (pathDelta != null)
                {
                    if (velocityDelta.HasValue || pathDelta.Length != 2 * frames)
                        throw new ArgumentException("Expected one XZ displacement per frame and no velocityDelta.");
                    flags = looped ? 6u : 4u;
                    for (int i = 0; i < frames; ++i)
                        Marshal.Copy(pathDelta, i * 2, IntPtr.Add(slab, (i * chains * Stride + 18) * sizeof(double)), 2);
                }
                var delta = velocityDelta.GetValueOrDefault();
                status = mg_solve_walk(frames, (uint)chains, flags, mode, (uint)blendFrames,
                    maxRoot, maxLimb, detectHz.Value, pivotOffset ?? delta.x, delta.z);
                if (status == 5) throw new InvalidOperationException("Insufficient walk evidence. Original rows retained.");
            }
            else status = mg_solve(frames, (uint)chains, looped ? 1u : 0u, mode,
                (uint)blendFrames, maxRoot, maxLimb);
            if (status != 0) throw new InvalidOperationException($"Motion Ground solve failed: ABI status {status}");
            Marshal.Copy(slab, rows, 0, rows.Length);
        }

        public static Vector3 Point(double[] rows, int index) =>
            new Vector3((float)rows[index], (float)rows[index + 1], (float)rows[index + 2]);
    }
}
