using System.Collections.Generic;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace MotionGround.Demo
{
    // A field surveyor in a layered expedition suit, tailored in metres.
    // Every garment is rigid and rides one hinge; ribbed bellows cover the
    // joints. The outsole's lowest lugs are exactly 10 cm below the ankle.
    // Limb meshes are modelled for the right side (+x outward) and mirrored.
    sealed class Surveyor
    {
        public const string Folder = "Assets/Comparison/";
        public readonly Transform actor, hips, spine, head;
        public readonly Transform[] shoulders = new Transform[2], elbows = new Transform[2], hands = new Transform[2];
        public readonly GroundRig rig;
        readonly Material shell, cloth, twill, canvas, web, under, rubber, safety, ember, glass, light, alloy;

        public static Transform Node(Transform parent, string name, Vector3 offset = default)
        {
            var t = new GameObject(name).transform;
            t.SetParent(parent, false);
            t.localPosition = offset;
            return t;
        }

        // Matte finishes (cloth, floor) skip the studio reflection.
        public static Material Finish(string name, string hex, float gloss = .28f, bool flat = false, float metal = 0)
        {
            ColorUtility.TryParseHtmlString("#" + hex, out Color paint);
            var mat = new Material(Shader.Find(flat ? "Unlit/Color" : "Standard")) { name = name, color = paint };
            if (!flat)
            {
                mat.SetFloat("_Glossiness", gloss);
                mat.SetFloat("_Metallic", metal);
                if (gloss < .15f)
                {
                    mat.SetFloat("_GlossyReflections", 0);
                    mat.EnableKeyword("_GLOSSYREFLECTIONS_OFF");
                }
            }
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

        static void Wear(Transform bone, string name, (Mesh mesh, Material[] finishes) skin, bool mirror = false)
        {
            Transform t = Part(bone,name,skin.mesh,null);
            t.GetComponent<MeshRenderer>().sharedMaterials = skin.finishes;
            if (mirror) t.localScale = new Vector3(-1,1,1);
        }

        static (float, float, float, float) Slice(float y, float w, float back, float front) => (y,w,(front-back)/2,(front+back)/2);
        public static float Ease(float from, float to, float t) => Mathf.SmoothStep(0,1,Mathf.InverseLerp(from,to,t));

        void Pouch(Clay c, Form on, float y, float a, Vector3 size)
        {
            c.Stud(canvas,on,y,a,size.z*.5f,size,.45f);
            c.Stud(web,on,y + size.y*.3f,a,size.z*.5f + .004f,new(size.x+.006f,size.y*.46f,size.z+.004f),.45f);
            c.Stud(alloy,on,y + size.y*.14f,a,size.z + .006f,new(.012f,.012f,.006f),1);
        }

        Clay Helmet()
        {
            var c = new Clay();
            var dome = new Form(.86f,3,(-.04f,.074f,.09f,0),(-.02f,.094f,.114f,.004f),(.03f,.114f,.138f,.008f),(.09f,.125f,.15f,.008f),
                (.145f,.125f,.15f,.004f),(.19f,.115f,.138f,-.002f),(.228f,.092f,.112f,-.01f),(.252f,.058f,.072f,-.016f),(.262f,.02f,.028f,-.018f));
            c.Loft(shell,dome,32);
            c.Bellows(under,new(0,-.05f,-.004f),.072f,.082f,.07f,3,16,.3f);

            // Wraparound lens in a gasket, narrowing toward the temples, with two optics behind it.
            (float, float) Eye(float u, float v, float margin)
            {
                float t = 2*u-1;
                return (Mathf.Lerp(.034f + .046f*t*t - margin,.168f - .014f*t*t + margin,v),t*(78 + 500*margin));
            }
            c.Plate(under,dome,16,5,(u,v) => Eye(u,v,.009f),0,.004f);
            c.Plate(glass,dome,16,6,(u,v) => Eye(u,v,0),.004f,.003f,.06f);
            for (int s = -1; s <= 1; s += 2)
            {
                int side = s;
                c.Plate(light,dome,3,3,(u,v) => (Mathf.Lerp(.112f,.126f,v) - .004f*(side > 0 ? u : 1-u),side*24 + (2*u-1)*10),.007f,.0012f,.2f);
            }

            // Brow shade under a bright band, temple plates and crown vents.
            c.Patch(under,10,4,(u,v) =>
            {
                float a = Mathf.Lerp(-72,72,u);
                Vector3 root = dome.At(.186f,a,-.004f), away = dome.Normal(.186f,a);
                away = new Vector3(away.x,0,away.z).normalized;
                float reach = .01f + .036f*Mathf.Cos(a*Mathf.Deg2Rad*1.15f);
                return (root + away*(reach*v) + Vector3.down*(.22f*reach*v*v),(Vector3.up + away*.3f).normalized);
            },.008f,.003f,.08f,true);
            c.Plate(safety,dome,14,3,(u,v) => (Mathf.Lerp(.196f,.212f,v),Mathf.Lerp(-76,76,u)),0,.004f);
            for (int s = -1; s <= 1; s += 2)
            {
                int side = s;
                c.Plate(shell,dome,7,6,(u,v) =>
                {
                    float back = side > 0 ? u : 1-u;
                    return (Mathf.Lerp(.118f + .03f*back,.214f - .02f*back,v),side*(84 + 64*back));
                },0,.004f);
                c.Stud(alloy,dome,.236f,s*34,.002f,new(.032f,.007f,.012f));
                c.Stud(alloy,dome,.222f,s*40,.002f,new(.032f,.007f,.012f));
            }

            // Jaw guard with breather slats and twin filter canisters.
            var jaw = new Form(.7f,2,(-.046f,.068f,.058f,.084f),(-.03f,.088f,.076f,.085f),(.008f,.094f,.081f,.083f),
                (.03f,.09f,.07f,.08f),(.042f,.07f,.05f,.078f));
            c.Loft(under,jaw,20);
            foreach (float y in new[] { -.022f, -.006f, .01f }) c.Stud(alloy,jaw,y,0,.001f,new(.062f,.007f,.008f));
            for (int s = -1; s <= 1; s += 2)
            {
                Vector3 seat = jaw.At(-.006f,s*52), axis = jaw.Normal(-.006f,s*52);
                c.Drum(under,seat + axis*.004f,axis,.03f,.03f,14);
                c.Drum(alloy,seat + axis*.022f,axis,.024f,.01f,14);
                c.Drum(safety,seat + axis*.028f,axis,.013f,.006f,10);

                // Ear pods.
                c.Drum(under,new(s*.119f,.066f,-.006f),Vector3.right,.047f,.036f,16);
                c.Drum(alloy,new(s*.138f,.066f,-.006f),Vector3.right,.031f,.012f,14);
                c.Drum(light,new(s*.145f,.066f,-.006f),Vector3.right,.01f,.004f,8);
            }

            // Dorsal crest rising to a fin behind the crown.
            var path = new List<Vector3>();
            var ups = new List<Vector3>();
            foreach (float y in new[] { .214f, .23f, .244f, .255f, .261f }) path.Add(dome.At(y,0));
            foreach (float y in new[] { .261f, .25f, .228f, .195f, .15f, .095f, .04f }) path.Add(dome.At(y,180));
            foreach (Vector3 p in path) ups.Add((p - new Vector3(0,.1f,-.01f)).normalized);
            var ridge = new[] { new Vector2(-.016f,-.006f), new Vector2(-.006f,.011f), new Vector2(.006f,.011f), new Vector2(.016f,-.006f) };
            var rise = new[] { .4f, .7f, .9f, 1.1f, 1.4f, 2, 3, 3.8f, 3.4f, 2.2f, 1.2f, .5f };
            c.Sweep(shell,path,ups,ridge,false,i => new Vector2(1,rise[i]));
            // Rear vent block with a tail marker.
            c.Plate(under,dome,6,4,(u,v) => (Mathf.Lerp(0,.075f,v),Mathf.Lerp(142,218,u)),0,.004f);
            foreach (float y in new[] { .022f, .04f, .058f })
                for (int s = -1; s <= 1; s += 2) c.Stud(alloy,dome,y,180 + s*18,.004f,new(.034f,.007f,.006f));
            c.Stud(safety,dome,.105f,180,.02f,new(.012f,.03f,.006f));

            // Whip antenna on the left pod.
            c.Tube(alloy,6,(new Vector3(-.129f,.1f,-.03f),.0045f),(new Vector3(-.135f,.2f,-.046f),.004f),(new Vector3(-.141f,.36f,-.08f),.003f));
            c.Ball(safety,new(-.141f,.366f,-.081f),Vector3.one*.009f,8);
            return c;
        }

        Clay Torso()
        {
            var c = new Clay();
            var jacket = new Form(.8f,3,(.03f,.126f,.09f,0),(.07f,.135f,.098f,.002f),(.15f,.15f,.108f,.006f),(.24f,.172f,.122f,.01f),
                (.32f,.186f,.126f,.006f),(.375f,.18f,.112f,0),(.415f,.14f,.092f,-.004f),(.445f,.085f,.072f,-.006f),(.46f,.058f,.06f,-.006f));
            c.Bellows(under,new(0,.02f,0),.13f,.096f,.16f,5,20,.25f);
            c.Loft(cloth,jacket,28);
            c.Quilt(under,jacket,.438f,.475f,2,.004f,.004f,16);
            c.Belt(alloy,jacket,.45f,.014f,.007f,.008f,20);
            c.Bellows(under,new(0,.48f,-.004f),.06f,.066f,.07f,3,14,.2f);

            // Split breastplate with a V hem, rib guards below, darker side panels.
            c.Plate(under,jacket,3,6,(u,v) => (Mathf.Lerp(.2f,.388f,v),Mathf.Lerp(-5,5,u)),0,.003f);
            c.Plate(alloy,jacket,3,6,(u,v) => (Mathf.Lerp(.066f,.204f,v),Mathf.Lerp(-2.4f,2.4f,u)),0,.003f,.2f);
            c.Stud(alloy,jacket,.196f,0,.005f,new(.014f,.022f,.006f));
            for (int s = -1; s <= 1; s += 2)
            {
                int side = s;
                c.Plate(shell,jacket,8,7,(u,v) =>
                {
                    float t = side > 0 ? Mathf.Lerp(.045f,1,u) : Mathf.Lerp(-1,-.045f,u);
                    return (Mathf.Lerp(.206f + .034f*Mathf.Abs(t),.394f - .022f*t*t,v),t*57);
                },0,.006f,.08f);
                c.Plate(shell,jacket,6,4,(u,v) =>
                {
                    float a = side > 0 ? Mathf.Lerp(9,54,u) : Mathf.Lerp(-54,-9,u), inner = side > 0 ? u : 1-u;
                    return (Mathf.Lerp(.112f + .02f*inner,.188f + .034f*inner,v),a);
                },0,.005f);
                c.Plate(twill,jacket,5,9,(u,v) => (Mathf.Lerp(.075f,.31f,v),side*90 + (2*u-1)*Mathf.Lerp(30,22,v)),0,.004f);

                // Shoulder straps run from the belt over the trapezius to the pack.
                c.Strap(web,jacket,.036f,.005f,.008f,5,(.075f,s*23),(.3f,s*27),(.385f,s*31),(.428f,s*48),(.438f,s*90),
                    (.425f,s*135),(.37f,s*152),(.15f,s*158));
                c.Stud(alloy,jacket,.262f,s*26.5f,.014f,new(.044f,.015f,.006f));
                c.Stud(alloy,jacket,.12f,s*23.5f,.014f,new(.044f,.015f,.006f));
            }
            c.Strap(web,jacket,.022f,.004f,.013f,8,(.348f,-29),(.348f,29));
            c.Stud(alloy,jacket,.348f,0,.018f,new(.036f,.03f,.008f));
            c.Stud(under,jacket,.348f,0,.021f,new(.016f,.018f,.008f));

            // Status readout on the plate, radio on the left strap, tag on the right.
            c.Stud(under,jacket,.292f,0,.009f,new(.088f,.042f,.012f));
            c.Stud(light,jacket,.292f,0,.016f,new(.056f,.01f,.003f));
            c.Stud(under,jacket,.31f,-27,.024f,new(.044f,.08f,.03f),.5f);
            c.Stud(light,jacket,.33f,-27,.04f,new(.014f,.007f,.003f));
            c.Stud(alloy,jacket,.3f,-27,.04f,new(.026f,.026f,.003f),.5f);
            Vector3 mast = jacket.At(.35f,-31,.03f);
            c.Tube(under,6,(mast,.005f),(mast + new Vector3(-.004f,.06f,-.004f),.0045f),(mast + new Vector3(-.01f,.13f,-.012f),.003f));
            c.Stud(safety,jacket,.215f,27,.014f,new(.03f,.044f,.007f));

            // Framed pack with a hard lid, lumbar pad and lashed bedroll.
            var pack = new Form(.5f,2,(.095f,.1f,.05f,-.172f),(.115f,.122f,.062f,-.176f),(.25f,.128f,.068f,-.18f),
                (.37f,.125f,.066f,-.179f),(.39f,.12f,.06f,-.178f));
            c.Loft(canvas,pack,20);
            c.Block(under,new(0,.15f,-.108f),new(.17f,.11f,.036f),null,.5f);
            c.Loft(shell,new Form(.5f,2,(.375f,.131f,.071f,-.18f),(.4f,.132f,.072f,-.18f),(.432f,.118f,.06f,-.177f),(.444f,.09f,.04f,-.174f)),20);
            c.Belt(web,pack,.165f,.022f,.004f,.001f,20);
            c.Belt(web,pack,.335f,.022f,.004f,.001f,20);
            c.Stud(alloy,pack,.165f,90,.006f,new(.03f,.026f,.006f));
            c.Stud(alloy,pack,.335f,90,.006f,new(.03f,.026f,.006f));
            // Battery pod and a side pocket.
            c.Block(safety,new(-.03f,.25f,-.258f),new(.11f,.12f,.04f),null,.5f,12);
            c.Block(under,new(-.03f,.25f,-.279f),new(.07f,.05f,.008f),null,.5f);
            c.Block(light,new(-.03f,.262f,-.284f),new(.04f,.006f,.003f));
            c.Stud(canvas,pack,.21f,90,.01f,new(.09f,.14f,.022f),.45f);
            c.Stud(web,pack,.268f,90,.022f,new(.094f,.03f,.008f),.45f);
            int roll = c.Count;
            var mat = new Form(1,1,(-.13f,.03f,.03f,0),(-.122f,.043f,.043f,0),(.122f,.043f,.043f,0),(.13f,.03f,.03f,0));
            c.Loft(twill,mat,14);
            c.Belt(web,mat,-.07f,.018f,.004f,.001f,14);
            c.Belt(web,mat,.07f,.018f,.004f,.001f,14);
            c.Move(roll,new(0,.487f,-.176f),Quaternion.Euler(0,0,90));

            // Range pole in orange and white bands, topped by a prism beacon.
            Vector3 foot = new(.09f,.07f,-.262f), tip = new(.09f,.8f,-.262f);
            c.Drum(shell,(foot+tip)/2,Vector3.up,.0115f,tip.y-foot.y,10);
            for (int k = 0; k < 4; ++k) c.Drum(safety,new(foot.x,.15f + .18f*k,foot.z),Vector3.up,.013f,.09f,10);
            c.Drum(alloy,tip,Vector3.up,.018f,.02f,10);
            c.Ball(light,tip + Vector3.up*.028f,new(.02f,.022f,.02f),10);
            c.Block(web,new(.09f,.15f,-.255f),new(.05f,.02f,.03f));
            c.Block(web,new(.09f,.345f,-.255f),new(.05f,.02f,.03f));
            return c;
        }

        Clay Pelvis()
        {
            var c = new Clay();
            var seat = new Form(.75f,3,(-.088f,.07f,.066f,0),(-.06f,.13f,.095f,0),(0,.162f,.108f,0),(.06f,.155f,.105f,0),
                (.11f,.138f,.096f,0),(.137f,.124f,.088f,0));
            c.Loft(cloth,seat,28);
            c.Plate(twill,seat,8,5,(u,v) => (Mathf.Lerp(-.07f,.03f*Mathf.Abs(2*u-1),v),Mathf.Lerp(-34,34,u)),0,.004f);
            c.Belt(web,seat,.095f,.044f,.007f,.001f,28);
            c.Stud(alloy,seat,.095f,0,.011f,new(.062f,.038f,.008f));
            c.Stud(under,seat,.095f,0,.014f,new(.03f,.02f,.008f));
            Pouch(c,seat,.052f,38,new(.07f,.09f,.04f));
            Pouch(c,seat,.052f,-38,new(.07f,.09f,.04f));
            Pouch(c,seat,.056f,-152,new(.075f,.08f,.036f));
            for (int s = -1; s <= 1; s += 2)
            {
                int side = s;
                // Hip guards hang over the joint.
                c.Plate(shell,seat,7,6,(u,v) =>
                {
                    float t = 2*u-1;
                    return (Mathf.Lerp(-.075f + .04f*t*t,.062f,v),side*90 + t*33);
                },0,.007f);
            }
            // Signal canister across the small of the back.
            c.Drum(alloy,new(0,.03f,-.138f),Vector3.right,.034f,.15f,14);
            c.Drum(safety,new(.082f,.03f,-.138f),Vector3.right,.036f,.022f,14);
            c.Drum(safety,new(-.082f,.03f,-.138f),Vector3.right,.036f,.022f,14);
            // Coiled line clipped behind the right hip.
            Vector3 hang = seat.At(.02f,128,.028f), off = seat.Normal(.02f,128);
            Vector3 across = Vector3.Cross(Vector3.up,off).normalized;
            var ring = new Vector2[6];
            for (int j = 0; j < 6; ++j) ring[j] = .0065f*new Vector2(Mathf.Cos(Mathf.PI*j/3),Mathf.Sin(Mathf.PI*j/3));
            for (int k = 0; k < 3; ++k)
            {
                var path = new List<Vector3>();
                var ups = new List<Vector3>();
                for (int i = 0; i < 14; ++i)
                {
                    float a = 2*Mathf.PI*i/14;
                    path.Add(hang + off*(.012f*(k-1)) + (across*Mathf.Cos(a) + Vector3.up*Mathf.Sin(a))*(.046f - .003f*k) + Vector3.down*.03f);
                    ups.Add(off);
                }
                c.Sweep(shell,path,ups,ring,true);
            }
            c.Stud(alloy,seat,.062f,128,.02f,new(.02f,.05f,.012f),1);
            return c;
        }

        Clay Thigh()
        {
            var c = new Clay();
            var quad = new Form(.9f,3,(.05f,.04f,.045f,0),(.03f,.074f,.08f,0),(-.02f,.086f,.094f,.004f),(-.12f,.084f,.094f,.008f),
                (-.24f,.072f,.08f,.006f),(-.33f,.062f,.068f,.002f),(-.39f,.056f,.06f,0),(-.41f,.05f,.054f,0));
            c.Loft(cloth,quad,24);
            c.Plate(twill,quad,8,11,(u,v) => (Mathf.Lerp(-.315f,-.03f,v),Mathf.Lerp(-168,-56,u)),0,.004f);
            c.Quilt(under,quad,-.408f,-.335f,3,.003f,.003f,18);
            // Cuisse: slanted top, pointed toward the knee.
            c.Plate(shell,quad,9,8,(u,v) =>
            {
                float point = Mathf.Abs(u-.42f)/.58f;
                return (Mathf.Lerp(-.318f + .075f*point,Mathf.Lerp(-.118f,-.062f,u),v),Mathf.Lerp(-44,80,u));
            },0,.006f,.07f);
            c.Stud(alloy,quad,-.096f,64,.006f,new(.011f,.011f,.004f),1);
            c.Stud(alloy,quad,-.136f,-30,.006f,new(.011f,.011f,.004f),1);
            c.Belt(web,quad,-.165f,.022f,.0095f,.001f,20);
            c.Belt(web,quad,-.262f,.02f,.0095f,.001f,20);
            c.Stud(alloy,quad,-.165f,62,.011f,new(.028f,.026f,.006f));
            c.Stud(alloy,quad,-.262f,58,.011f,new(.026f,.024f,.006f));
            // Cargo pocket behind the plate.
            c.Stud(canvas,quad,-.2f,116,.014f,new(.078f,.11f,.028f),.45f);
            c.Stud(web,quad,-.162f,116,.03f,new(.084f,.04f,.008f),.45f);
            c.Stud(alloy,quad,-.172f,116,.036f,new(.012f,.012f,.005f),1);
            return c;
        }

        Clay Shin()
        {
            var c = new Clay();
            c.Bellows(under,default,.058f,.062f,.125f,5,16);
            var calf = new Form(.92f,3,(0,.05f,.052f,0),(-.05f,.058f,.062f,-.004f),(-.13f,.062f,.07f,-.012f),(-.22f,.054f,.06f,-.008f),
                (-.31f,.046f,.05f,-.002f),(-.38f,.042f,.046f,0),(-.41f,.04f,.044f,0));
            c.Loft(cloth,calf,20);
            c.Plate(twill,calf,8,12,(u,v) => (Mathf.Lerp(-.3f,-.05f,v),Mathf.Lerp(112,248,u)),0,.004f);
            // Knee cop with a raised boss, pivot caps either side.
            var cap = Form.Orb(.065f,.094f,.071f,.004f);
            c.Plate(shell,cap,9,7,(u,v) =>
            {
                float s = 2*v-1;
                return (Mathf.Lerp(-.084f,.072f,v),(2*u-1)*72*Mathf.Sqrt(1 - .86f*s*s*s*s));
            },0,.005f,.08f);
            c.Plate(under,cap,4,4,(u,v) => (Mathf.Lerp(-.03f,.03f,v),Mathf.Lerp(-25,25,u)),.005f,.005f,.15f);
            c.Plate(safety,cap,4,3,(u,v) => (Mathf.Lerp(-.008f,.008f,v),Mathf.Lerp(-16,16,u)),.01f,.003f,.15f);
            for (int s = -1; s <= 1; s += 2)
            {
                c.Drum(alloy,new(s*.06f,0,0),Vector3.right,.025f,.016f,12);
                c.Drum(under,new(s*.069f,0,0),Vector3.right,.011f,.006f,8);
            }
            // Greave with a keel and vent slots, strapped twice.
            c.Plate(shell,calf,9,9,(u,v) =>
            {
                float t = 2*u-1;
                return (Mathf.Lerp(-.345f + .022f*t*t,-.098f - .04f*t*t,v),t*Mathf.Lerp(52,66,v));
            },0,.005f,.07f);
            c.Plate(shell,calf,4,7,(u,v) => (Mathf.Lerp(-.325f,-.125f,v),Mathf.Lerp(-17,17,u)*Mathf.Lerp(.7f,1,v)),.005f,.005f,.12f);
            foreach (float y in new[] { -.205f, -.222f, -.239f }) c.Stud(under,calf,y,40,.0045f,new(.024f,.007f,.004f));
            c.Belt(web,calf,-.165f,.02f,.009f,.001f,18);
            c.Belt(web,calf,-.292f,.018f,.009f,.001f,18);
            c.Stud(alloy,calf,-.165f,82,.011f,new(.024f,.024f,.006f));
            c.Stud(alloy,calf,-.292f,82,.011f,new(.022f,.022f,.006f));
            // Bright gaiter cuff over a ribbed ankle.
            c.Quilt(safety,calf,-.382f,-.342f,2,.006f,.004f,18);
            c.Quilt(under,calf,-.415f,-.376f,2,.004f,.003f,16);
            c.Bellows(under,new(0,-.42f,0),.047f,.05f,.085f,4,14);
            return c;
        }

        // Straight-last coordinates become a foot: narrow heel, toe turned in and sprung.
        static Vector3 Last(Vector3 p)
        {
            float t = Mathf.InverseLerp(-.11f,.215f,p.z), toe = Mathf.Clamp01((t-.72f)/.28f);
            return new Vector3(p.x*(.84f + .16f*Ease(.3f,.68f,t)) - .012f*Ease(.45f,1,t),p.y + .011f*toe*toe,p.z);
        }

        Clay Boot()
        {
            var c = new Clay { warp = Last };
            var midsole = new Form(.72f,1,(-.079f,.064f,.164f,.052f),(-.074f,.0675f,.1675f,.052f),(-.057f,.0675f,.1675f,.052f),(-.053f,.064f,.164f,.052f));
            c.Loft(shell,midsole,28);
            c.Belt(safety,midsole,-.0655f,.005f,.002f,-.0005f,28);
            var upper = new Form(.7f,3,Slice(-.06f,.06f,-.106f,.21f),Slice(-.04f,.0615f,-.108f,.209f),Slice(-.022f,.059f,-.106f,.197f),
                Slice(-.008f,.055f,-.102f,.152f),Slice(.01f,.052f,-.097f,.106f),Slice(.03f,.051f,-.093f,.076f),Slice(.05f,.05f,-.089f,.06f));
            c.Loft(safety,upper,28);
            // Padded collar around a dark lining.
            c.Belt(ember,upper,.045f,.014f,.007f,-.001f,20);
            c.Loft(under,new Form(.7f,1,Slice(.046f,.046f,-.086f,.056f),Slice(.0535f,.047f,-.087f,.057f)),16);

            // Toe bumper, mudguards and heel counter.
            c.Plate(rubber,upper,10,4,(u,v) =>
            {
                float t = 2*u-1;
                return (Mathf.Lerp(-.055f,-.034f + .014f*(1-t*t),v),t*80);
            },0,.003f);
            for (int s = -1; s <= 1; s += 2)
            {
                int side = s;
                c.Plate(ember,upper,7,3,(u,v) => (Mathf.Lerp(-.055f,-.034f,v),side*110 + (2*u-1)*31),0,.003f);
                c.Plate(ember,upper,3,6,(u,v) => (Mathf.Lerp(-.02f,.04f,v),side*27 + (2*u-1)*12),0,.004f,.15f);
            }
            c.Plate(ember,upper,8,5,(u,v) => (Mathf.Lerp(-.055f,-.004f + .03f*Mathf.Sin(Mathf.PI*u),v),Mathf.Lerp(140,220,u)),0,.004f);
            c.Tube(web,6,(new Vector3(0,.022f,-.1f),.0045f),(new Vector3(0,.06f,-.11f),.0045f),(new Vector3(0,.078f,-.1f),.0045f),(new Vector3(0,.058f,-.09f),.0045f));
            c.Plate(shell,upper,5,4,(u,v) => (Mathf.Lerp(-.03f + .008f*u,.004f + .012f*u,v),Mathf.Lerp(84,128,u)),0,.004f);
            foreach (float a in new[] { 94f, 104, 114 }) c.Stud(under,upper,-.008f,a,.0035f,new(.005f,.016f,.004f));

            // Tongue, crossed laces and a buckled ankle strap.
            c.Plate(under,upper,4,6,(u,v) => (Mathf.Lerp(-.024f,.046f,v),Mathf.Lerp(-16,16,u)),0,.003f,.15f);
            c.Block(under,upper.At(.05f,0) + new Vector3(0,.012f,-.004f),new(.044f,.034f,.012f),Quaternion.Euler(-24,0,0),.5f);
            for (int k = 0; k < 4; ++k)
            {
                float y = -.014f + .0125f*k;
                c.Cord(shell,upper,.003f,.005f,5,(y,-27),(y+.0125f,27));
                c.Cord(shell,upper,.003f,.005f,5,(y,27),(y+.0125f,-27));
            }
            c.Strap(web,upper,.018f,.004f,.0085f,4,(.026f,-150),(.026f,-60),(.025f,0),(.026f,60),(.026f,150));
            c.Stud(alloy,upper,.026f,64,.0125f,new(.026f,.025f,.006f));
            return c;
        }

        Clay Sole()
        {
            var c = new Clay { warp = Last };
            c.Loft(rubber,new Form(.72f,1,(-.094f,.058f,.158f,.052f),(-.089f,.063f,.163f,.052f),(-.076f,.063f,.163f,.052f)),28);
            // Heel block, arch gap, then forefoot lugs. Planted lugs end at -10 cm.
            foreach (var (z,w) in new[] { (-.09f,.1f), (-.062f,.118f), (-.034f,.118f), (.03f,.118f), (.058f,.118f), (.086f,.118f),
                                          (.114f,.118f), (.142f,.116f), (.17f,.106f), (.195f,.08f) })
                c.Block(rubber,new(0,-.096f,z),new(w,.008f,.019f));
            return c;
        }

        Clay UpperArm()
        {
            var c = new Clay();
            c.Bellows(under,default,.058f,.062f,.118f,4,14);
            var sleeve = new Form(.95f,2,(.02f,.04f,.045f,0),(-.02f,.054f,.06f,0),(-.1f,.055f,.062f,0),(-.2f,.048f,.054f,0),
                (-.27f,.044f,.048f,0),(-.29f,.04f,.044f,0));
            c.Loft(cloth,sleeve,18);
            c.Plate(twill,sleeve,6,9,(u,v) => (Mathf.Lerp(-.24f,-.04f,v),Mathf.Lerp(-150,-30,u)),0,.004f);
            c.Quilt(under,sleeve,-.285f,-.238f,2,.003f,.003f,16);
            // Two-lame pauldron with an inset service panel, bright trim under the lower lame.
            float Hem(float u) => .05f*Mathf.Sin(Mathf.PI*u);
            c.Plate(safety,sleeve,8,3,(u,v) => (Mathf.Lerp(-.108f,-.07f,v) - Hem(u),Mathf.Lerp(24,156,u)),0,.004f);
            c.Plate(shell,sleeve,8,5,(u,v) => (Mathf.Lerp(-.092f - Hem(u),-.03f,v),Mathf.Lerp(20,160,u)),0,.005f,.07f);
            var cap = Form.Orb(.07f,.09f,.076f);
            c.Plate(shell,cap,10,7,(u,v) => (Mathf.Lerp(-.02f - .02f*Mathf.Sin(Mathf.PI*u),.08f,v),Mathf.Lerp(14,166,u)),0,.006f,.07f);
            c.Plate(under,cap,4,4,(u,v) => (Mathf.Lerp(-.012f,.04f,v),Mathf.Lerp(64,116,u)),.006f,.0025f,.15f);
            c.Stud(safety,cap,.014f,90,.0085f,new(.03f,.008f,.004f));
            c.Stud(alloy,cap,-.012f,34,.006f,new(.011f,.011f,.004f),1);
            c.Stud(alloy,cap,-.012f,146,.006f,new(.011f,.011f,.004f),1);
            c.Belt(web,sleeve,-.21f,.018f,.005f,.001f,16);
            c.Stud(alloy,sleeve,-.21f,90,.006f,new(.022f,.022f,.006f));
            return c;
        }

        static readonly Form Fore = new(.95f,2,(0,.042f,.046f,0),(-.04f,.05f,.054f,0),(-.1f,.05f,.052f,0),(-.19f,.04f,.042f,0),(-.24f,.035f,.038f,0));

        Clay Forearm()
        {
            var c = new Clay();
            c.Bellows(under,default,.05f,.054f,.1f,4,14);
            c.Loft(cloth,Fore,18);
            c.Plate(twill,Fore,5,8,(u,v) => (Mathf.Lerp(-.19f,-.035f,v),Mathf.Lerp(-140,-40,u)),0,.004f);
            // Bracer along the back of the arm and an elbow cop.
            c.Plate(shell,Fore,8,8,(u,v) =>
            {
                float t = 2*u-1;
                return (Mathf.Lerp(-.198f,-.04f - .04f*t*t,v),90 + t*82);
            },0,.005f,.07f);
            var cop = Form.Orb(.053f,.072f,.057f);
            c.Plate(shell,cop,6,6,(u,v) =>
            {
                float s = 2*v-1;
                return (Mathf.Lerp(-.05f,.052f,v),180 + (2*u-1)*58*Mathf.Sqrt(1 - .8f*s*s*s*s));
            },0,.005f,.1f);
            c.Belt(web,Fore,-.082f,.018f,.009f,.001f,16);
            c.Belt(web,Fore,-.17f,.016f,.009f,.001f,16);
            c.Stud(alloy,Fore,-.082f,-80,.011f,new(.02f,.02f,.006f));
            c.Stud(alloy,Fore,-.17f,-80,.011f,new(.018f,.018f,.006f));
            c.Quilt(safety,Fore,-.238f,-.204f,2,.004f,.003f,16);
            return c;
        }

        Clay Console()
        {
            var c = new Clay();
            c.Stud(under,Fore,-.125f,90,.011f,new(.056f,.076f,.014f),.5f);
            c.Stud(light,Fore,-.119f,90,.019f,new(.04f,.046f,.003f),.5f);
            c.Stud(safety,Fore,-.154f,90,.019f,new(.012f,.008f,.004f));
            c.Stud(alloy,Fore,-.154f,78,.019f,new(.012f,.008f,.004f));
            return c;
        }

        Clay Hand()
        {
            var c = new Clay();
            // Flared gauntlet, then a palm whose back faces outward.
            c.Loft(under,new Form(.9f,2,(.04f,.047f,.05f,0),(.022f,.046f,.049f,0),(-.008f,.035f,.04f,0),(-.03f,.021f,.039f,.004f)),14);
            c.Loft(web,new Form(.9f,1,(.03f,.0485f,.0515f,0),(.041f,.0495f,.0525f,0),(.047f,.047f,.05f,0)),14);
            var palm = new Form(.6f,2,(-.012f,.016f,.034f,.004f),(-.05f,.019f,.045f,.006f),(-.086f,.018f,.044f,.004f),(-.102f,.013f,.038f,.002f));
            c.Loft(under,palm,14);
            c.Plate(shell,palm,5,5,(u,v) => (Mathf.Lerp(-.092f,-.03f,v),Mathf.Lerp(48,132,u)),0,.004f,.12f);
            // Four fingers in a relaxed curl toward the palm.
            var reach = new[] { 1, 1.1f, 1.02f, .82f };
            for (int f = 0; f < 4; ++f)
            {
                float z = .036f - .0225f*f, fan = (1.5f-f)*.045f, bend = 10 + 4*f, r = f == 3 ? .0092f : .0105f;
                Vector3 at = new(-.001f,-.096f,z);
                var bones = new (Vector3 at, float radius)[7];
                bones[0] = (at + new Vector3(0,.012f,0),r);
                int joint = 1;
                foreach (float length in new[] { .034f, .024f, .021f })
                {
                    float rad = bend*Mathf.Deg2Rad;
                    Vector3 along = new Vector3(-Mathf.Sin(rad),-Mathf.Cos(rad),fan)*(length*reach[f]);
                    bones[joint++] = (at + along*.45f,r*.93f);
                    bones[joint++] = (at += along,r);
                    bend += 24 + 3*f;
                    r *= .93f;
                }
                bones[6].radius = r*.8f;
                c.Tube(under,8,bones);
                // Armour scales on the first two phalanges leave the knuckles bare.
                Vector3 back = (bones[0].at + bones[2].at)/2 + new Vector3(.0105f,-.004f,0);
                c.Block(shell,back,new(.006f,.022f,.017f),Quaternion.Euler(0,0,-(10 + 4*f)),.5f);
                Quaternion curl = Quaternion.Euler(0,0,-(34 + 7*f));
                c.Block(shell,bones[3].at + curl*new Vector3(.0095f,0,0),new(.005f,.014f,.015f),curl,.5f);
            }
            Vector3 root = new(-.006f,-.04f,.04f);
            c.Tube(under,8,(root,.0135f),(root + new Vector3(-.006f,-.02f,.016f),.0125f),(root + new Vector3(-.014f,-.042f,.026f),.012f),
                (root + new Vector3(-.022f,-.058f,.027f),.0105f),(root + new Vector3(-.028f,-.072f,.024f),.008f));
            return c;
        }

        public Surveyor()
        {
            shell = Finish("Porcelain","EDE6D7",.4f);
            cloth = Finish("Ripstop","6E7B8C",.06f);
            twill = Finish("Twill","4C5869",.06f);
            canvas = Finish("Canvas","C3B08A",.05f);
            web = Finish("Webbing","35404C",.1f);
            under = Finish("Carbon","27333F",.3f);
            rubber = Finish("Rubber","111C26",.13f);
            safety = Finish("Tangerine","FF6D23",.32f);
            ember = Finish("Ember","C2470E",.2f);
            glass = Finish("Visor","7FB2C2",.95f,metal:1);
            light = Finish("Beacon","A2F5ED",flat:true);
            alloy = Finish("Aluminium","A9BEC8",.6f,metal:.85f);

            actor = Node(null,"Surveyor");
            hips = Node(actor,"Hips");
            rig = hips.gameObject.AddComponent<GroundRig>();
            rig.chains = new GroundRig.Chain[2];
            Wear(hips,"Pelvis",Pelvis().Bake("Pelvis"));
            spine = Node(hips,"Spine",new(0,.1f,0));
            Wear(spine,"Torso",Torso().Bake("Torso"));
            head = Node(spine,"Head",new(0,.5f,.012f));
            Wear(head,"Helmet",Helmet().Bake("Helmet"));
            var upperArm = UpperArm().Bake("Upper arm");
            var forearm = Forearm().Bake("Forearm");
            var hand = Hand().Bake("Glove");
            var thigh = Thigh().Bake("Thigh");
            var shin = Shin().Bake("Shin");
            var boot = Boot().Bake("Boot");
            var sole = Sole().Bake("Sole");
            for (int i = 0; i < 2; ++i)
            {
                float s = i == 0 ? 1 : -1;
                string side = i == 0 ? " R" : " L";
                bool mirror = i == 1;
                shoulders[i] = Node(spine,"Arm"+side,new(s*.205f,.4f,0));
                Wear(shoulders[i],"Sleeve",upperArm,mirror);
                elbows[i] = Node(shoulders[i],"Elbow",new(0,-.29f,0));
                Wear(elbows[i],"Bracer",forearm,mirror);
                hands[i] = Node(elbows[i],"Hand",new(0,-.26f,0));
                Wear(hands[i],"Glove",hand,mirror);

                var hip = Node(hips,"Thigh"+side,new(s*.1f,0,0));
                var knee = Node(hip,"Knee",new(0,-.42f,0));
                var ankle = Node(knee,"Ankle",new(0,-.42f,0));
                rig.chains[i] = new GroundRig.Chain { upper = hip, middle = knee, distal = ankle };
                Wear(hip,"Cuisse",thigh,mirror);
                Wear(knee,"Greave",shin,mirror);
                Wear(ankle,"Boot",boot,mirror);
                Wear(ankle,"Sole",sole,mirror);
                Node(ankle,"Contact",new(0,-.1f,.03f));
            }
            // Wrist console on the camera-side arm only.
            Wear(elbows[0],"Console",Console().Bake("Console"));
        }
    }
}
