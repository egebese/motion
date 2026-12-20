using System;
using System.IO;
using UnityEditor;
using UnityEngine;
using static MotionGround.GroundSolver;

namespace MotionGround.Editor
{
    public static class GroundCheck
    {
        const float Link = .42f;

        [Serializable]
        sealed class Fixture
        {
            public int fps, frames, chains, looped, blend;
            public double maxRoot, maxLimb;
            public double[] rows;

            public int Index(int frame, int chain) => (frame * chains + chain) * Stride;
            public Vector3 Root(int frame) => (Point(rows, Index(frame, 0)) + Point(rows, Index(frame, 1))) * .5f;

            public GroundRig.Support Support(int frame, int chain)
            {
                int i = Index(frame, chain);
                // The shared take has identity world orientation at both feet.
                return new GroundRig.Support {
                    localPoint = new Vector3((float)(rows[i+9] - rows[i+6]), (float)(rows[i+10] - rows[i+7]),
                        (float)(rows[i+11] - rows[i+8])),
                    planted = rows[i+12] == 1,
                    worldHeight = rows[i+16]
                };
            }

            public void Repair(double[] slab) => Solve(slab, chains, looped == 1, Mode.RootAndIK, blend, maxRoot, maxLimb);

            public double Compare(double[] actual, int start, int end, double tolerance)
            {
                double max = 0;
                for (int i = 0; i < rows.Length; i += Stride)
                    for (int j = start; j < end; ++j)
                    {
                        double diff = Math.Abs(actual[i+j] - rows[i+j]);
                        if (!(diff <= tolerance))
                            throw new InvalidDataException($"Row {i / Stride}, column {j}: got {actual[i+j]:R}, expected {rows[i+j]:R}");
                        max = Math.Max(max, diff);
                    }
                return max;
            }
        }

        [Serializable]
        sealed class Report
        {
            public bool ok;
            public string unity, clip, prefab, error;
            public int frames, chains, fps;
            public int shippedFrames;
            public float automaticRawM, automaticFixedM;
            public double maxNativeError, maxCaptureError, maxSampledSolveError;
            public float maxFkErrorM, maxCurveError, maxReplayErrorM, maxMarkerErrorM, maxLengthErrorM, maxFootAngleDeg;
        }

        static Transform Child(Transform parent, string name, Vector3 offset = default)
        {
            var t = new GameObject(name).transform;
            t.SetParent(parent, false);
            t.localPosition = offset;
            return t;
        }

        static GroundRig CreateRig()
        {
            Transform actor = new GameObject("GroundActor").transform;
            var rig = Child(actor, "Motion").gameObject.AddComponent<GroundRig>();
            rig.chains = new GroundRig.Chain[2];
            for (int i = 0; i < rig.chains.Length; ++i)
            {
                var thigh = Child(rig.transform, "Thigh" + i);
                var shin = Child(thigh, "Shin", Vector3.down * Link);
                var foot = Child(shin, "Foot", Vector3.down * Link);
                rig.chains[i] = new GroundRig.Chain { upper = thigh, middle = shin, distal = foot };
            }
            return rig;
        }

        static AnimationClip Source(Fixture take, GroundRig rig)
        {
            var source = new GroundClip(rig, take.frames, take.fps);
            for (int f = 0; f < take.frames; ++f)
            {
                rig.transform.position = take.Root(f);
                for (int c = 0; c < take.chains; ++c)
                {
                    var limb = rig.chains[c];
                    int at = take.Index(f, c);
                    Vector3 hip = Point(take.rows, at), knee = Point(take.rows, at+3), foot = Point(take.rows, at+6);
                    limb.upper.position = hip;
                    limb.upper.rotation = GroundRig.Swing(Vector3.down, knee - hip);
                    limb.middle.rotation = GroundRig.Swing(Vector3.down, foot - knee);
                    limb.distal.rotation = Quaternion.identity;
                }
                source.Record(f);
            }
            return source.Build("Source");
        }

        static float CheckPose(Fixture take, GroundRig rig, int frame, Report report)
        {
            Vector3 delta = Point(take.rows, take.Index(frame, 0) + 17);
            float max = Vector3.Distance(rig.transform.position, take.Root(frame) + delta);
            for (int i = 0; i < take.chains; ++i)
            {
                int at = take.Index(frame, i);
                var c = rig.chains[i];
                Vector3 hip = c.upper.position, knee = c.middle.position, foot = c.distal.position;
                max = Mathf.Max(max, Vector3.Distance(hip, Point(take.rows, at) + delta));
                max = Mathf.Max(max, Vector3.Distance(knee, Point(take.rows, at + 20)));
                Vector3 target = Point(take.rows, at + 23);
                max = Mathf.Max(max, Vector3.Distance(foot, target));
                Vector3 offset = take.Support(frame, i).localPoint;
                float marker = Vector3.Distance(c.distal.TransformPoint(offset), target + offset);
                float length = Mathf.Max(Mathf.Abs(Vector3.Distance(hip, knee) - Link), Mathf.Abs(Vector3.Distance(knee, foot) - Link));
                Quaternion q = c.distal.rotation;
                float angle = 2 * Mathf.Rad2Deg * Mathf.Atan2(new Vector3(q.x, q.y, q.z).magnitude, Mathf.Abs(q.w));
                if (!(max <= .0005f && marker <= .0005f && length <= .00001f && angle <= .01f))
                    throw new InvalidDataException($"Frame {frame}, chain {i}: FK {max}, marker {marker}, length {length}, foot {angle} degrees");
                report.maxMarkerErrorM = Mathf.Max(report.maxMarkerErrorM, marker);
                report.maxLengthErrorM = Mathf.Max(report.maxLengthErrorM, length);
                report.maxFootAngleDeg = Mathf.Max(report.maxFootAngleDeg, angle);
            }
            return max;
        }

        static void Verify(Fixture take, Report report)
        {
            if (take.chains != 2 || take.frames < 2 || take.frames > 8192 || take.fps != 60 ||
                (take.looped != 0 && take.looped != 1) || take.rows.Length != take.frames * take.chains * Stride)
                throw new InvalidDataException("Expected the two-leg 60 Hz ABI 1 fixture.");
            report.frames = take.frames;
            report.chains = take.chains;
            report.fps = take.fps;

            // Separate f64 ABI parity from the Unity float transform round trip.
            var canonical = new double[take.rows.Length];
            for (int i = 0; i < canonical.Length; i += Stride) Array.Copy(take.rows, i, canonical, i, 17);
            take.Repair(canonical);
            report.maxNativeError = take.Compare(canonical, 17, Stride, 1e-8);

            GroundRig rig = CreateRig();
            GameObject actor = rig.transform.parent.gameObject;
            AnimationClip source = Source(take, rig);
            void Sample(int frame) => source.SampleAnimation(actor, (float)frame / take.fps);
            Sample(0);
            string prefabPath = AssetDatabase.GenerateUniqueAssetPath("Assets/GroundActor.prefab");
            var prefab = PrefabUtility.SaveAsPrefabAsset(actor, prefabPath);
            if (!prefab) throw new IOException("Could not save sample rig.");
            report.prefab = Path.GetFullPath(prefabPath);

            // No marker schedule goes into AutoRepair. Check the original
            // fixture's labelled left stance only after replaying the result.
            var automatic = rig.AutoRepair(take.frames, take.fps, take.looped == 1, Sample);
            Vector3 rawStart = default, fixedStart = default;
            for (int f = 0; f < take.frames && take.Support(f, 0).planted; ++f)
            {
                Sample(f);
                Transform foot = rig.chains[0].distal;
                if (f == 0) rawStart = foot.position;
                report.automaticRawM = Mathf.Max(report.automaticRawM, Vector3.Distance(rawStart, foot.position));
                rig.Apply(automatic, f);
                if (f == 0) fixedStart = foot.position;
                report.automaticFixedM = Mathf.Max(report.automaticFixedM, Vector3.Distance(fixedStart, foot.position));
            }
            if (!(report.automaticRawM > .01f && report.automaticFixedM < .001f))
                throw new InvalidDataException($"Automatic stance: {report.automaticRawM} to {report.automaticFixedM} m");
            double[] sampled = rig.Capture(take.frames, take.looped == 1, Sample, take.Support);
            report.maxCaptureError = take.Compare(sampled, 0, 17, 1e-5);
            take.Repair(sampled);
            report.maxSampledSolveError = take.Compare(sampled, 17, Stride, 2e-4);
            var bake = new GroundClip(rig, take.frames, take.fps);
            for (int f = 0; f < take.frames; ++f)
            {
                Sample(f);
                rig.Apply(sampled, f);
                report.maxFkErrorM = Mathf.Max(report.maxFkErrorM, CheckPose(take, rig, f, report));
                bake.Record(f);
            }
            string path = AssetDatabase.GenerateUniqueAssetPath("Assets/Grounded.anim");
            AssetDatabase.CreateAsset(bake.Build("Grounded"), path);
            AssetDatabase.SaveAssets();
            AssetDatabase.ImportAsset(path, ImportAssetOptions.ForceSynchronousImport | ImportAssetOptions.ForceUpdate);
            var saved = AssetDatabase.LoadAssetAtPath<AnimationClip>(path);
            report.maxCurveError = bake.ReadBack(saved);
            report.clip = Path.GetFullPath(path);

            // A fresh instance exercises the asset bindings, not the last applied pose.
            Replay(take, report, prefab, saved);
            if (!string.IsNullOrEmpty(Environment.GetEnvironmentVariable("MG_REPLAY")))
            {
                var shipped = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/Shipped/GroundActor.prefab");
                var motion = AssetDatabase.LoadAssetAtPath<AnimationClip>("Assets/Shipped/Grounded.anim");
                Replay(take, report, shipped, motion);
                report.shippedFrames = take.frames;
            }
        }

        static void Replay(Fixture take, Report report, GameObject prefab, AnimationClip saved)
        {
            var replay = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
            var replayRig = replay.GetComponentInChildren<GroundRig>();
            for (int f = 0; f < take.frames; ++f)
            {
                saved.SampleAnimation(replay, (float)f / take.fps);
                report.maxReplayErrorM = Mathf.Max(report.maxReplayErrorM, CheckPose(take, replayRig, f, report));
            }
        }

        public static void Run()
        {
            string path = Environment.GetEnvironmentVariable("MG_REPORT");
            var report = new Report { unity = Application.unityVersion };
            try
            {
                string json = File.ReadAllText(Environment.GetEnvironmentVariable("MG_FIXTURE"));
                Verify(JsonUtility.FromJson<Fixture>(json), report);
                string batch = Environment.GetEnvironmentVariable("MG_BATCH");
                if (!string.IsNullOrEmpty(batch)) GroundBatch.Check(batch);
                report.ok = true;
            }
            catch (Exception e)
            {
                report.error = e.ToString();
                throw;
            }
            finally
            {
                using var output = new StreamWriter(File.Open(path, FileMode.CreateNew, FileAccess.Write));
                output.WriteLine(JsonUtility.ToJson(report, true));
            }
        }
    }
}
