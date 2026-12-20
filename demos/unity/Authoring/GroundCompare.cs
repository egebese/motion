using System;
using System.Collections.Generic;
using System.IO;
using MotionGround;
using UnityEditor;
using UnityEditor.Animations;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using static MotionGround.Demo.Surveyor;
using static MotionGround.GroundSolver;

namespace MotionGround.Demo
{
    public static class GroundCompare
    {
        const float Travel = 1.2f;
        const float Lane = 1.06f;
        static readonly Quaternion View = Quaternion.LookRotation(new Vector3(-.84f,-.19f,-.54f));

        [Serializable]
        sealed class Take
        {
            public int fps, frames, chains, looped, blend;
            public double maxRoot, maxLimb;
            public double[] rows;
            public int At(int frame, int chain) => (frame * chains + chain) * Stride;
            public GroundRig.Support Support(int frame, int chain)
            {
                int offset = At(frame,chain);
                return new GroundRig.Support {
                    localPoint = Point(rows,offset+9) - Point(rows,offset+6),
                    planted = rows[offset+12] == 1,
                    worldHeight = rows[offset+16]
                };
            }

            public void Pose(Surveyor body, int frame)
            {
                float u = (float)frame / (frames-1);
                var start = Point(rows, At(0,0));
                Vector3 authored = Point(rows, At(frames-1,0)) - start;
                // One intentional gameplay edit: drive the same walk at 1 m/s.
                var travelEdit = (Travel * Vector3.forward - authored) * u;
                body.hips.position = .5f * (Point(rows, At(frame,0)) + Point(rows, At(frame,1))) + travelEdit;
                float a = 2 * Mathf.PI * (u - .035f);
                float swing = Mathf.Cos(a);
                body.spine.localRotation = Quaternion.Euler(5 - 1.5f*Mathf.Sin(2*a), 9*swing, 3*Mathf.Sin(a));
                body.head.localRotation = Quaternion.Euler(-4 + 1.8f*Mathf.Sin(2*a-.6f), -6*swing, -2*Mathf.Sin(a));
                for (int i = 0; i < 2; ++i)
                {
                    float s = i == 0 ? 1 : -1;
                    body.shoulders[i].localRotation = Quaternion.Euler(7 + s*24*swing, 0, 7*s);
                    body.elbows[i].localRotation = Quaternion.Euler(-24 + s*9*Mathf.Cos(a-.42f),0,0);
                    body.hands[i].localRotation = Quaternion.Euler(6 + s*5*Mathf.Cos(a-.8f),0,0);
                    var c = body.rig.chains[i];
                    int at = At(frame,i);
                    Vector3 hip = Point(rows,at), knee = Point(rows,at+3), foot = Point(rows,at+6);
                    c.upper.rotation = GroundRig.Swing(Vector3.down, knee - hip);
                    c.middle.rotation = GroundRig.Swing(Vector3.down, foot - knee);
                    c.distal.rotation = Quaternion.identity;
                }
            }
        }

        static AnimationClip Bake(Take take, Surveyor body, string name, Action<int> pose)
        {
            var bones = new List<Transform> { body.spine, body.head };
            for (int i = 0; i < take.chains; ++i)
            {
                var limb = body.rig.chains[i];
                bones.AddRange(new[] { limb.upper, limb.middle, limb.distal, body.shoulders[i], body.elbows[i], body.hands[i] });
            }
            var bindings = new List<EditorCurveBinding>();
            void Bind(Transform bone, string property, int dimensions)
            {
                string path = AnimationUtility.CalculateTransformPath(bone,body.actor);
                for (int j = 0; j < dimensions; ++j)
                    bindings.Add(EditorCurveBinding.FloatCurve(path,typeof(Transform),property + "xyzw"[j]));
            }
            Bind(body.hips,"m_LocalPosition.",3);
            foreach (Transform bone in bones) Bind(bone,"m_LocalRotation.",4);
            var keys = new Keyframe[bindings.Count][];
            var curves = new AnimationCurve[bindings.Count];
            for (int j = 0; j < keys.Length; ++j) keys[j] = new Keyframe[take.frames];
            for (int f = 0; f < take.frames; ++f)
            {
                pose(f);
                float time = (float)f/take.fps;
                int channel = 0;
                for (int j = 0; j < 3; ++j) keys[channel++][f] = new Keyframe(time, body.hips.localPosition[j]);
                foreach (Transform bone in bones)
                {
                    Quaternion q = bone.localRotation;
                    for (int j = 0; j < 4; ++j) keys[channel++][f] = new Keyframe(time, q[j]);
                }
            }
            for (int j = 0; j < curves.Length; ++j)
            {
                curves[j] = new AnimationCurve(keys[j]);
                for (int f = 0; f < take.frames; ++f) curves[j].SmoothTangents(f,0);
            }
            var clip = new AnimationClip { name = name, frameRate = take.fps };
            AnimationUtility.SetEditorCurves(clip,bindings.ToArray(),curves);
            clip.EnsureQuaternionContinuity();
            return SaveLoop(clip);
        }

        static AnimationClip SaveLoop(AnimationClip clip)
        {
            var settings = AnimationUtility.GetAnimationClipSettings(clip);
            settings.loopTime = true;
            settings.loopBlend = false;
            AnimationUtility.SetAnimationClipSettings(clip,settings);
            AssetDatabase.CreateAsset(clip, Folder + clip.name + ".anim");
            return clip;
        }

        static void Play(Transform root, AnimationClip clip)
        {
            var animator = root.gameObject.AddComponent<Animator>();
            animator.runtimeAnimatorController = AnimatorController.CreateAnimatorControllerAtPathWithClip(
                Folder + clip.name + ".controller",clip);
            animator.applyRootMotion = false;
            animator.cullingMode = AnimatorCullingMode.AlwaysAnimate;
        }

        static void Label(Transform parent, Vector3 at, string name, string color)
        {
            var t = Node(parent,name,at);
            t.rotation = View;
            var text = t.gameObject.AddComponent<TextMesh>();
            text.font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            t.GetComponent<MeshRenderer>().sharedMaterial = text.font.material;
            text.anchor = TextAnchor.MiddleCenter;
            text.alignment = TextAlignment.Center;
            text.fontSize = 96;
            text.characterSize = .014f;
            text.fontStyle = FontStyle.Bold;
            ColorUtility.TryParseHtmlString("#"+color, out Color ink);
            text.color = ink;
            text.text = name;
        }

        static void Stage(Take take)
        {
            var deck = Node(null,"Fixed ground | 10 cm divisions");
            var floor = Finish("Ground","131D29",.01f);
            var track = Finish("Track","273649",.02f);
            foreach (Material surface in new[] { floor, track })
            {
                surface.SetFloat("_SpecularHighlights",0);
                surface.EnableKeyword("_SPECULARHIGHLIGHTS_OFF");
            }
            var rule = Finish("Grid","91A4B8",flat:true);
            var highlight = Finish("Divisions","95A9BA",flat:true);
            var cube = Resources.GetBuiltinResource<Mesh>("Cube.fbx");
            Part(deck,"Ground",cube,floor,new(0,-.06f,0)).localScale = new(40,.10f,40);
            // Positions are world-fixed. The track motif repeats after one
            // whole stride, so the camera and both walkers can wrap together.
            var small = new List<CombineInstance>();
            var major = new List<CombineInstance>();
            var travel = Node(null,"Tracking camera");
            var carriage = Node(travel,"Dolly");
            for (int lane = 0; lane < 2; ++lane)
            {
                Vector3 offset = View * Vector3.right * (lane == 0 ? -Lane : Lane);
                Part(deck,"Lane " + (lane+1),cube,track,offset + new Vector3(0,-.025f,0)).localScale = new(.89f,.05f,32);
                for (int tick = -65; tick <= 85; ++tick)
                {
                    bool longTick = tick%3 == 0;
                    for (int side = -1; side <= 1; side += 2)
                    {
                        float length = longTick ? .414f : .116f;
                        var center = offset + new Vector3(side*(.42f - length*.5f),.0007f,tick*.1f);
                        var scale = new Vector3(length,.001f,longTick ? .009f : .006f);
                        (longTick ? major : small).Add(new CombineInstance { mesh = cube,
                            transform = Matrix4x4.TRS(center,Quaternion.identity,scale) });
                    }
                }
                Label(carriage,offset + Vector3.up*2.01f,lane == 0 ? "RAW" : "MOTION GROUND",lane == 0 ? "FFAD75" : "8AE8D5");
            }
            void Marks(string name, List<CombineInstance> parts, Material ink)
            {
                var ticks = new Mesh { name = name };
                ticks.CombineMeshes(parts.ToArray());
                AssetDatabase.CreateAsset(ticks, Folder + name + ".asset");
                Part(deck,name,ticks,ink).GetComponent<MeshRenderer>().shadowCastingMode = ShadowCastingMode.Off;
            }
            Marks("Major",major,highlight);
            Marks("Minor",small,rule);
            var cam = Node(carriage,"Main Camera",Vector3.up*.98f - View*Vector3.forward*6).gameObject.AddComponent<Camera>();
            cam.transform.rotation = View;
            cam.tag = "MainCamera";
            cam.orthographic = true;
            cam.orthographicSize = 1.22f;
            cam.nearClipPlane = .05f;
            cam.farClipPlane = 40;
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = new Color32(27,39,54,255);
            var follow = new AnimationClip { name = "Dolly", frameRate = take.fps };
            AnimationUtility.SetEditorCurve(follow,EditorCurveBinding.FloatCurve("Dolly",typeof(Transform),"m_LocalPosition.z"),
                AnimationCurve.Linear(0,0,(float)(take.frames-1)/take.fps,Travel));
            Play(travel,SaveLoop(follow));
            RenderSettings.skybox = null;
            RenderSettings.ambientMode = AmbientMode.Flat;
            RenderSettings.ambientLight = new Color32(123,136,155,255);
            RenderSettings.reflectionIntensity = 0;
            void Lamp(string name, Vector3 at, Color color, float power, bool shadows)
            {
                var light = Node(null,name,at).gameObject.AddComponent<Light>();
                light.transform.rotation = Quaternion.LookRotation(-at);
                light.type = LightType.Directional;
                light.color = color;
                light.intensity = power;
                if (shadows) { light.shadows = LightShadows.Soft; light.shadowStrength = .78f; light.shadowNormalBias = .12f; }
            }
            Lamp("Key",new(3,6,4),new Color32(255,239,221,255),.9f,true);
            Lamp("Edge",new(-2,3,-5),new Color32(180,218,255,255),.68f,false);
        }

        public static void Build()
        {
            var take = JsonUtility.FromJson<Take>(File.ReadAllText(Environment.GetEnvironmentVariable("MG_FIXTURE")));
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
            var body = new Surveyor();
            var raw = Bake(take,body,"Raw",f => take.Pose(body,f));
            void Sample(int frame) => raw.SampleAnimation(body.actor.gameObject,(float)frame/take.fps);
            var measured = body.rig.Capture(take.frames,take.looped == 1,Sample,take.Support);
            Solve(measured,take.chains,take.looped == 1,Mode.RootAndIK,take.blend,take.maxRoot,take.maxLimb);
            var fixedClip = Bake(take,body,"Motion Ground",f => { Sample(f); body.rig.Apply(measured,f); });
            UnityEngine.Object.DestroyImmediate(body.rig);
            var corrected = UnityEngine.Object.Instantiate(body.actor);
            body.actor.name = "Raw";
            corrected.name = "Motion Ground";
            body.actor.position = View * Vector3.left * Lane;
            corrected.position = View * Vector3.right * Lane;
            Sample(0);
            fixedClip.SampleAnimation(corrected.gameObject,0);
            Play(body.actor,raw);
            Play(corrected,fixedClip);
            Stage(take);
            const string path = "Assets/GroundCompare.unity";
            if (!EditorSceneManager.SaveScene(scene,path)) throw new IOException(path);
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(path,true) };
            AssetDatabase.SaveAssets();
        }
    }
}
