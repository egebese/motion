using System.Collections.Generic;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace MotionGround.Demo
{
    // Rigid shells, tailored in metres. The actor moves by rotating its hinges;
    // the boot's bottom ring is exactly 10 cm below the ankle.
    sealed class Surveyor
    {
        public const string Folder = "Assets/Comparison/";
        public readonly Transform actor, hips, spine, head;
        public readonly Transform[] shoulders = new Transform[2], elbows = new Transform[2], hands = new Transform[2];
        public readonly GroundRig rig;
        readonly Mesh panel, joint, boot, shinShell, thighShell, torso, helmet, shield;
        readonly Material ivory, graphite, rubber, safety, glass, light, alloy;

        public static Transform Node(Transform parent, string name, Vector3 offset = default)
        {
            var t = new GameObject(name).transform;
            t.SetParent(parent, false);
            t.localPosition = offset;
            return t;
        }

        // Horizontal sections of a rounded rectangle. Each row is (height,
        // half-width, half-depth, forward offset), ordered from bottom to top.
        static Mesh Loft(string name, float exponent, params (float y, float w, float d, float z)[] rows)
        {
            const int n = 32;
            var points = new List<Vector3>();
            var indices = new List<int>();
            float Shape(float v) => Mathf.Sign(v) * Mathf.Pow(Mathf.Abs(v), exponent);
            foreach (var row in rows)
                for (int i = 0; i < n; ++i)
                {
                    float a = 2 * Mathf.PI * i / n;
                    points.Add(new Vector3(row.w * Shape(Mathf.Sin(a)), row.y, row.z + row.d * Shape(Mathf.Cos(a))));
                }
            void Tri(int i, int j, int k) { indices.Add(i); indices.Add(j); indices.Add(k); }
            for (int row = 1; row < rows.Length; ++row)
                for (int i = 0; i < n; ++i)
                {
                    int a = (row - 1) * n + i, b = (row - 1) * n + (i+1)%n;
                    Tri(a, b, b+n);
                    Tri(a, b+n, a+n);
                }
            int top = points.Count - n;
            for (int j = 1; j < n-1; ++j)
            {
                Tri(0, j+1, j);
                Tri(top, top+j, top+j+1);
            }
            var mesh = new Mesh { name = name };
            mesh.SetVertices(points);
            mesh.SetTriangles(indices, 0);
            mesh.RecalculateNormals();
            if (name == "Panel") AssetDatabase.CreateAsset(mesh, Folder + "Shells.asset");
            else AssetDatabase.AddObjectToAsset(mesh, Folder + "Shells.asset");
            return mesh;
        }

        public static Material Finish(string name, string hex, float gloss = .28f, bool flat = false)
        {
            ColorUtility.TryParseHtmlString("#" + hex, out Color paint);
            var mat = new Material(Shader.Find(flat ? "Unlit/Color" : "Standard")) { name = name, color = paint };
            if (!flat) mat.SetFloat("_Glossiness", gloss);
            AssetDatabase.CreateAsset(mat, Folder + name + ".mat");
            return mat;
        }

        public static Transform Part(Transform parent, string name, Mesh mesh, Material mat, Vector3 offset = default)
        {
            Transform t = Node(parent, name, offset);
            t.gameObject.AddComponent<MeshFilter>().sharedMesh = mesh;
            var r = t.gameObject.AddComponent<MeshRenderer>();
            r.sharedMaterial = mat;
            r.lightProbeUsage = LightProbeUsage.Off;
            r.reflectionProbeUsage = ReflectionProbeUsage.Off;
            return t;
        }

        Transform Cap(Transform parent, string name, Material finish, Vector3 center, Vector3 size, bool round = false)
        {
            Transform t = Part(parent, name, round ? joint : panel, finish, center);
            // Sphere.fbx has radius 1; our panel and input dimensions span 1.
            t.localScale = round ? size*.5f : size;
            return t;
        }

        void Hub(Transform parent, float x, float radius)
        {
            float sign = Mathf.Sign(x);
            var mount = Cap(parent, "Axle", graphite, new(x,0,0), new(radius,.035f,radius));
            mount.localRotation = Quaternion.Euler(0,0,90);
            var cap = Cap(parent, "Disc", alloy, new(x + sign*.019f,0,0), new(radius*.71f,.011f,radius*.71f));
            cap.localRotation = mount.localRotation;
        }

        public Surveyor()
        {
            panel = Loft("Panel", .58f, (-.5f,.39f,.39f,0),(-.45f,.472f,.472f,0),(-.33f,.5f,.5f,0),
                         (.33f,.5f,.5f,0),(.45f,.472f,.472f,0),(.5f,.39f,.39f,0));
            joint = Resources.GetBuiltinResource<Mesh>("Sphere.fbx");
            boot = Loft("Boot", .64f, (-.074f,.074f,.158f,.064f),(-.059f,.075f,.162f,.064f),
                        (-.024f,.072f,.151f,.058f),(-.005f,.065f,.113f,.031f),(.04f,.062f,.074f,-.002f),(.061f,.052f,.064f,-.002f));
            shinShell = Loft("Greave", .73f, (-.372f,.052f,.05f,0),(-.355f,.059f,.06f,0),
                             (-.155f,.072f,.086f,-.01f),(-.088f,.073f,.073f,0),(-.063f,.057f,.06f,0));
            thighShell = Loft("Cuisses", .76f,(-.364f,.061f,.065f,0),(-.34f,.073f,.074f,0),
                              (-.139f,.085f,.096f,0),(-.088f,.086f,.086f,0),(-.06f,.074f,.077f,0));
            torso = Loft("Breastplate", .72f, (.09f,.135f,.094f,0),(.111f,.16f,.11f,0),(.29f,.207f,.144f,.008f),
                         (.349f,.205f,.13f,0),(.39f,.147f,.108f,0),(.399f,.099f,.08f,0));
            helmet = Loft("Helmet", .79f, (-.151f,.089f,.109f,.019f),(-.126f,.134f,.147f,.009f),
                          (-.04f,.159f,.168f,.005f),(.062f,.164f,.174f,0),(.114f,.152f,.151f,-.003f),
                          (.156f,.112f,.112f,-.008f),(.178f,.057f,.06f,-.012f),(.181f,.023f,.025f,-.012f));
            shield = Loft("Shield", .66f,(-.079f,.115f,.088f,.085f),(-.056f,.137f,.112f,.079f),
                          (.034f,.151f,.125f,.069f),(.059f,.147f,.117f,.071f),(.074f,.134f,.105f,.068f));
            ivory = Finish("Porcelain", "EDE6D7");
            graphite = Finish("Carbon", "273540");
            rubber = Finish("Rubber", "111C26", .13f);
            safety = Finish("Tangerine", "FF6D23");
            glass = Finish("Visor", "102634", .68f);
            light = Finish("Beacon", "A2F5ED", flat:true);
            alloy = Finish("Aluminium", "8EABB6", .49f);

            actor = Node(null, "Surveyor");
            hips = Node(actor, "Hips");
            rig = hips.gameObject.AddComponent<GroundRig>();
            rig.chains = new GroundRig.Chain[2];
            Cap(hips,"Core",graphite,new(0,.036f,0),new(.338f,.18f,.206f));
            Cap(hips,"Belt",safety,new(0,.085f,0),new(.345f,.046f,.228f));
            spine = Node(hips,"Spine",new(0,.098f,0));
            Cap(spine,"Bellows",rubber,new(0,.047f,0),new(.25f,.157f,.17f));
            Part(spine,"Chest",torso,ivory);
            Cap(spine,"Pack",graphite,new(0,.212f,-.143f),new(.242f,.318f,.128f));
            Cap(spine,"Battery",safety,new(0,.236f,-.195f),new(.213f,.246f,.079f));
            Cap(spine,"Badge",graphite,new(0,.285f,.149f),new(.136f,.071f,.019f));
            Cap(spine,"Readout",light,new(0,.285f,.16f),new(.085f,.014f,.004f));
            Cap(spine,"Neck",graphite,new(0,.427f,0),new(.131f,.119f,.139f));
            Cap(spine,"Collar",safety,new(0,.404f,0),new(.226f,.032f,.215f));
            head = Node(spine,"Head",new(0,.597f,.021f));
            Part(head,"Dome",helmet,ivory);
            Part(head,"Faceplate",shield,glass);
            for (int i = 0; i < 2; ++i)
            {
                float s = i == 0 ? 1 : -1;
                string side = i == 0 ? " R" : " L";
                Cap(head,"Optic"+side,light,new(s*.067f,0,.186f),new(.021f,.051f,.017f));
                Hub(head,s*.155f,.119f);
                shoulders[i] = Node(spine,"Arm"+side,new(s*.228f,.31f,0));
                var arm = shoulders[i];
                Cap(arm,"Socket",rubber,default,new(.145f,.151f,.155f),true);
                Cap(arm,"Sleeve",ivory,new(0,-.106f,0),new(.124f,.207f,.135f));
                Cap(arm,"Mantle",safety,new(0,-.012f,0),new(.161f,.158f,.184f));
                Hub(arm,s*.078f,.089f);
                elbows[i] = Node(arm,"Elbow",new(0,-.272f,0));
                var elbow = elbows[i];
                Cap(elbow,"Hinge",graphite,new(0,.014f,0),new(.107f,.143f,.118f),true);
                Cap(elbow,"Guard",ivory,new(0,-.112f,0),new(.115f,.192f,.132f));
                Cap(elbow,"Cuff",safety,new(0,-.192f,0),new(.121f,.043f,.133f));
                hands[i] = Node(elbow,"Hand",new(0,-.23f,0));
                Cap(hands[i],"Glove",graphite,new(0,-.047f,0),new(.089f,.143f,.115f));
                Cap(hands[i],"Thumb",rubber,new(-s*.033f,-.033f,.057f),new(.044f,.077f,.041f));

                var thigh = Node(hips,"Thigh"+side,new(s*.1f,0,0));
                var knee = Node(thigh,"Knee",new(0,-.42f,0));
                var ankle = Node(knee,"Ankle",new(0,-.42f,0));
                rig.chains[i] = new GroundRig.Chain { upper = thigh, middle = knee, distal = ankle };
                Cap(thigh,"Ball",rubber,default,new(.161f,.166f,.17f),true);
                Part(thigh,"Thigh shell",thighShell,ivory);
                Cap(knee,"Joint",graphite,default,new(.13f,.164f,.162f),true);
                Hub(knee,s*.06f,.105f);
                Part(knee,"Greave",shinShell,ivory);
                Cap(knee,"Ankle gaiter",graphite,new(0,-.371f,0),new(.106f,.105f,.115f));
                Cap(knee,"Stripe",safety,new(0,-.297f,0),new(.133f,.044f,.147f));
                Part(ankle,"Boot",boot,safety);
                Cap(ankle,"Sole",rubber,new(0,-.085f,.064f),new(.156f,.03f,.332f));
                Cap(ankle,"Welt",ivory,new(0,-.069f,.064f),new(.157f,.012f,.333f));
                Cap(ankle,"Heel tab",graphite,new(0,.027f,-.069f),new(.053f,.078f,.027f));
                Node(ankle,"Contact",new(0,-.1f,.03f));
            }
        }
    }
}
