using System;
using UnityEditor;
using UnityEngine;

namespace MotionGround.Editor
{
    // Dense transform tracks for the sample rig. The only position channels are
    // the motion root and the original hip attachments, never the knees or feet.
    sealed class GroundClip
    {
        readonly int fps;
        readonly EditorCurveBinding[] bindings;
        readonly Keyframe[][] keys;
        readonly GroundRig rig;

        public GroundClip(GroundRig rig, int frames, int fps)
        {
            this.rig = rig;
            this.fps = fps;
            bindings = new EditorCurveBinding[3 + rig.chains.Length * 15];
            keys = new Keyframe[bindings.Length][];
            int channel = 0;
            void Bind(Transform t, string property, int size)
            {
                string path = AnimationUtility.CalculateTransformPath(t, rig.transform.parent);
                for (int j = 0; j < size; ++j, ++channel)
                {
                    bindings[channel] = EditorCurveBinding.FloatCurve(path, typeof(Transform), property + "xyzw"[j]);
                    keys[channel] = new Keyframe[frames];
                }
            }
            Bind(rig.transform, "m_LocalPosition.", 3);
            foreach (var chain in rig.chains)
            {
                Bind(chain.upper, "m_LocalPosition.", 3);
                Bind(chain.upper, "m_LocalRotation.", 4);
                Bind(chain.middle, "m_LocalRotation.", 4);
                Bind(chain.distal, "m_LocalRotation.", 4);
            }
        }

        public void Record(int frame)
        {
            float time = (float)frame / fps;
            int channel = 0;
            void Position(Vector3 p)
            {
                for (int j = 0; j < 3; ++j) keys[channel++][frame] = new Keyframe(time, p[j]);
            }
            void Rotation(Quaternion q)
            {
                float dot = 0;
                if (frame > 0)
                    for (int j = 0; j < 4; ++j) dot += keys[channel + j][frame - 1].value * q[j];
                float sign = dot < 0 ? -1 : 1;
                for (int j = 0; j < 4; ++j) keys[channel++][frame] = new Keyframe(time, sign * q[j]);
            }
            Position(rig.transform.localPosition);
            foreach (var chain in rig.chains)
            {
                Position(chain.upper.localPosition);
                Rotation(chain.upper.localRotation);
                Rotation(chain.middle.localRotation);
                Rotation(chain.distal.localRotation);
            }
        }

        public AnimationClip Build(string name)
        {
            var clip = new AnimationClip { name = name, frameRate = fps };
            var curves = new AnimationCurve[bindings.Length];
            for (int i = 0; i < curves.Length; ++i) curves[i] = new AnimationCurve(keys[i]);
            AnimationUtility.SetEditorCurves(clip, bindings, curves);
            return clip;
        }

        public float ReadBack(AnimationClip clip)
        {
            if (!clip || clip.frameRate != fps || AnimationUtility.GetCurveBindings(clip).Length != bindings.Length)
                throw new InvalidOperationException("Saved animation binding or frame rate mismatch.");
            float max = 0;
            for (int i = 0; i < bindings.Length; ++i)
            {
                AnimationCurve curve = AnimationUtility.GetEditorCurve(clip, bindings[i]);
                if (curve == null || curve.length != keys[i].Length)
                    throw new InvalidOperationException($"Missing keys on channel {i}.");
                for (int f = 0; f < curve.length; ++f)
                {
                    Keyframe k = keys[i][f];
                    if (Mathf.Abs(curve[f].time - k.time) > 1e-6f)
                        throw new InvalidOperationException($"Shifted key on channel {i}, frame {f}.");
                    float error = Mathf.Abs(curve.Evaluate(k.time) - k.value);
                    if (!(error <= 1e-5f)) throw new InvalidOperationException($"Curve {i}, frame {f}: {error}");
                    max = Mathf.Max(max, error);
                }
            }
            return max;
        }
    }
}
