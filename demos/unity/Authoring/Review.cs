using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;

namespace MotionGround.Demo
{
    // Runs in a clean import of the playback project, without the native
    // plugin, rig or authoring code. Read motion off the actual scene feet.
    public static class Review
    {
        [Serializable] sealed class Source { public int frames, fps; public double[] rows; }
        [Serializable] sealed class Report
        {
            public string unity = Application.unityVersion;
            public int frames, fps, supportedIntervals, stillFrame;
            public float durationS, rawTravelM, correctedTravelM, cameraTravelM;
            public float rawMeanPlantSpeedMps, correctedMeanPlantSpeedMps;
            public float rawRightPlantPathM, correctedRightPlantPathM;
            public float rawPeakGroundErrorM, correctedPeakGroundErrorM, maxAnimatorDifferenceM;
        }

        static void Require(bool valid, string error)
        {
            if (!valid) throw new InvalidDataException(error);
        }

        static void Capture(Camera camera, string file)
        {
            Require(SystemInfo.graphicsDeviceType != GraphicsDeviceType.Null,"Capture requires graphics");
            var target = RenderTexture.GetTemporary(1600,900,24,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Default,4);
            var previous = RenderTexture.active;
            var pixels = new Texture2D(target.width,target.height,TextureFormat.RGB24,false);
            try
            {
                camera.targetTexture = target;
                camera.Render();
                RenderTexture.active = target;
                pixels.ReadPixels(new Rect(0,0,target.width,target.height),0,0);
                pixels.Apply();
                File.WriteAllBytes(file,pixels.EncodeToPNG());
            }
            finally
            {
                RenderTexture.active = previous;
                camera.targetTexture = null;
                RenderTexture.ReleaseTemporary(target);
                UnityEngine.Object.DestroyImmediate(pixels);
            }
        }

        public static void Check()
        {
            var source = JsonUtility.FromJson<Source>(File.ReadAllText(Environment.GetEnvironmentVariable("MG_FIXTURE")));
            var report = new Report { frames = source.frames, fps = source.fps, durationS = (float)(source.frames-1)/source.fps, stillFrame = 41 };
            EditorSceneManager.OpenScene("Assets/GroundCompare.unity");
            var clock = new[] { GameObject.Find("Raw").GetComponent<Animator>(), GameObject.Find("Motion Ground").GetComponent<Animator>(),
                                GameObject.Find("Tracking camera").GetComponent<Animator>() };
            var clips = new AnimationClip[3];
            var moving = new Transform[3];
            var travel = new float[3];
            var path = new float[2];
            var right = new float[2];
            var height = new float[2];
            var soles = new Transform[2,2];
            var positions = new Vector3[2,2,source.frames];
            var camera = Camera.main;
            for (int i = 0; i < clock.Length; ++i)
            {
                clips[i] = clock[i].runtimeAnimatorController.animationClips[0];
                Require(clips[i].isLooping && Mathf.Abs(clips[i].length-report.durationS)<1e-5f,"Clip timing: " + clips[i].name);
                moving[i] = clock[i].transform.Find(i == 2 ? "Dolly" : "Hips");
                if (i == 2) continue;
                for (int c = 0; c < 2; ++c)
                {
                    soles[i,c] = moving[i].Find("Thigh " + (c == 0 ? "R" : "L") + "/Knee/Ankle/Contact");
                    var bottom = soles[i,c].parent.Find("Sole").GetComponent<MeshFilter>();
                    var mesh = bottom.sharedMesh;
                    float soleY = bottom.transform.localPosition.y + mesh.bounds.min.y*bottom.transform.localScale.y;
                    Require(Mathf.Abs(soleY-soles[i,c].localPosition.y)<1e-5f,"Marker is not at outsole height");
                }
            }
            bool Plant(int f,int c) => source.rows[(f*2+c)*32+12] == 1;
            for (int f = 0; f < source.frames; ++f)
            {
                for (int i = 0; i < clock.Length; ++i)
                {
                    clips[i].SampleAnimation(clock[i].gameObject,(float)f/source.fps);
                    if (f == 0) travel[i] = -moving[i].position.z;
                    if (f == source.frames-1) travel[i] += moving[i].position.z;
                    if (i == 2) continue;
                    for (int c = 0; c < 2; ++c)
                    {
                        Vector3 p = positions[i,c,f] = soles[i,c].position;
                        if (!Plant(f,c)) continue;
                        height[i] = Mathf.Max(height[i],Mathf.Abs(p.y));
                        if (f == 0 || !Plant(f-1,c)) continue;
                        if (i == 0) ++report.supportedIntervals;
                        Vector3 step = p - positions[i,c,f-1];
                        step.y = 0;
                        path[i] += step.magnitude;
                        if (c == 0) right[i] += step.magnitude;
                    }
                }
            }
            report.rawTravelM = travel[0];
            report.correctedTravelM = travel[1];
            report.cameraTravelM = travel[2];
            report.rawMeanPlantSpeedMps = path[0] * source.fps / report.supportedIntervals;
            report.correctedMeanPlantSpeedMps = path[1] * source.fps / report.supportedIntervals;
            report.rawRightPlantPathM = right[0];
            report.correctedRightPlantPathM = right[1];
            report.rawPeakGroundErrorM = height[0];
            report.correctedPeakGroundErrorM = height[1];

            // Confirm that entering each controller's default state actually
            // drives these same transforms, not just direct clip sampling.
            foreach (var animator in clock) { animator.Rebind(); animator.Update(0); }
            for (int f = 0; f < source.frames-1; ++f)
            {
                if (f != 0) foreach (var animator in clock) animator.Update(1f/source.fps);
                for (int i = 0; i < 2; ++i)
                    for (int c = 0; c < 2; ++c)
                        report.maxAnimatorDifferenceM = Mathf.Max(report.maxAnimatorDifferenceM,
                            Vector3.Distance(soles[i,c].position,positions[i,c,f]));
                Require(Mathf.Abs(moving[2].localPosition.z-(float)f/source.fps) < .0005f,"Tracking mismatch: " + f);
                string output = Environment.GetEnvironmentVariable("MG_STILL");
                if (f == report.stillFrame && !string.IsNullOrEmpty(output)) Capture(camera,output);
            }
            File.WriteAllText(Environment.GetEnvironmentVariable("MG_REPORT"),JsonUtility.ToJson(report,true) + "\n");
            foreach (float distance in travel) Require(Mathf.Abs(distance-1.2f)<.0005f,"Incorrect net travel");
            Require(report.maxAnimatorDifferenceM < .0005f,"Animator failed to follow saved clips");
            Require(path[0] > .1f && path[1] < .1f*path[0],"Expected a measurable slide reduction");
            Require(height[1] < .001f,"Corrected boot left the floor during stance");
        }
    }
}
