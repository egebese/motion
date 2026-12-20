using System;
using UnityEngine;
using static MotionGround.GroundSolver;

namespace MotionGround
{
    [DisallowMultipleComponent]
    public sealed class GroundRig : MonoBehaviour
    {
        [Serializable]
        public struct Chain
        {
            public Transform upper, middle, distal;
        }

        public struct Support
        {
            public Vector3 localPoint; // in distal space, e.g. the heel, ball or palm
            public bool planted;
            public double worldHeight;
        }

        public Chain[] chains;

        void ValidateHierarchy()
        {
            if (chains == null || chains.Length < 1 || chains.Length > 8)
                throw new ArgumentException("Assign 1–8 chains.");
            for (int i = 0; i < chains.Length; ++i)
            {
                Chain c = chains[i];
                if (!c.upper || !c.middle || !c.distal || c.upper == transform ||
                    !c.upper.IsChildOf(transform) || c.middle.parent != c.upper || c.distal.parent != c.middle)
                    throw new ArgumentException($"Chain {i} must be upper → middle → distal below the motion root.");
                for (int j = 0; j < i; ++j)
                    if (chains[j].upper.IsChildOf(c.upper) || c.upper.IsChildOf(chains[j].upper))
                        throw new ArgumentException("Chains must be independent branches.");
            }
        }

        static void Set(double[] rows, int at, Vector3 p)
        {
            rows[at] = p.x;
            rows[at + 1] = p.y;
            rows[at + 2] = p.z;
        }

        // GroundRig already knows the joint chains. Default to the ankle for
        // leg-only rigs; optionally supply toe transforms to follow foot roll.
        public double[] AutoRepair(int frames, double hz, bool looped, Action<int> sample,
            Transform[] toes = null, double floor = 0, double maxRoot = .06, double maxLimb = .20,
            bool preserveRoll = false, (double x, double z)? velocityDelta = null, double[] pathDelta = null,
            double? pivotOffset = null)
        {
            ValidateHierarchy();
            if (!(hz >= 1 && hz <= 2000)) throw new ArgumentOutOfRangeException(nameof(hz));
            if (toes != null && toes.Length != chains.Length)
                throw new ArgumentException("Expected one toe (or null) per leg.");
            var rows = SampleRows(frames, looped, sample, null, toes);
            Solve(rows, chains.Length, looped, Mode.RootAndIK, Math.Min(120, (int)Math.Round(.1 * hz)),
                maxRoot, maxLimb, detectHz: hz, floor: floor, preserveRoll: preserveRoll,
                velocityDelta: velocityDelta, pathDelta: pathDelta, pivotOffset: pivotOffset);
            return rows;
        }

        // sample poses the complete *uncorrected* hierarchy, including world travel.
        // support(frame, chain) is a random-access schedule, not a velocity detector.
        public double[] Capture(int frames, bool looped, Action<int> sample, Func<int, int, Support> support)
        {
            ValidateHierarchy();
            return SampleRows(frames, looped, sample, support ?? throw new ArgumentNullException(nameof(support)), null);
        }

        double[] SampleRows(int frames, bool looped, Action<int> sample, Func<int, int, Support> support, Transform[] toes)
        {
            if (frames < 2 || frames > 8192) throw new ArgumentOutOfRangeException(nameof(frames));
            var rows = new double[frames * chains.Length * Stride];
            int at = 0;
            for (int frame = 0; frame < frames; ++frame)
            {
                sample(frame);
                for (int i = 0; i < chains.Length; ++i, at += Stride)
                {
                    Chain c = chains[i];
                    Set(rows, at, c.upper.position);
                    Set(rows, at + 3, c.middle.position);
                    Set(rows, at + 6, c.distal.position);
                    if (support == null)
                    {
                        Transform toe = toes?[i];
                        Vector3 point = toe ? toe.position : c.distal.position;
                        Set(rows, at + 9, point);
                        Set(rows, at + 13, point);
                        rows[at + 16] = toe ? 1 : 3;
                        continue;
                    }
                    Support s = support(frame, i);
                    Vector3 marker = c.distal.TransformPoint(s.localPoint);
                    Set(rows, at + 9, marker);
                    rows[at + 12] = s.planted ? 1 : 0;
                    // A switch frame also closes the preceding patch at this frame's pose.
                    if (s.planted && (frame > 0 || looped))
                    {
                        Support old = support(frame == 0 ? frames - 2 : frame - 1, i);
                        if (old.planted && !old.localPoint.Equals(s.localPoint))
                            marker = c.distal.TransformPoint(old.localPoint);
                    }
                    Set(rows, at + 13, marker);
                    rows[at + 16] = s.worldHeight;
                }
            }
            return rows;
        }

        // Keep sub-millimetre swings even when the float dot product rounds to 1.
        public static Quaternion Swing(Vector3 from, Vector3 to)
        {
            Vector3 axis = Vector3.Cross(from, to);
            float dot = Vector3.Dot(from, to);
            if (dot < 0)
            {
                float sine = axis.magnitude;
                if (sine == 0) return Quaternion.FromToRotation(from, to);
                return Quaternion.AngleAxis(Mathf.Atan2(sine, dot) * Mathf.Rad2Deg, axis / sine);
            }
            float w = Mathf.Sqrt(from.sqrMagnitude * to.sqrMagnitude) + dot;
            return new Quaternion(axis.x, axis.y, axis.z, w).normalized;
        }

        // Call once after resampling the original frame. Rotate each link from its
        // original world orientation, not from its parent's already corrected pose.
        public void Apply(double[] rows, int frame)
        {
            int at = checked(frame * chains.Length * Stride);
            transform.position += Point(rows, at + 17);
            foreach (Chain c in chains)
            {
                Vector3 knee = Point(rows, at + 20);
                Vector3 end = Point(rows, at + 23);
                Quaternion distal = c.distal.rotation;
                Quaternion middle = Swing(c.distal.position - c.middle.position, end - knee) * c.middle.rotation;
                c.upper.rotation = Swing(c.middle.position - c.upper.position, knee - c.upper.position) * c.upper.rotation;
                c.middle.rotation = middle;
                c.distal.rotation = distal;
                at += Stride;
            }
        }
    }
}
