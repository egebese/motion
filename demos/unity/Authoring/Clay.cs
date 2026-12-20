using System;
using System.Collections.Generic;
using UnityEditor;
using UnityEngine;

namespace MotionGround.Demo
{
    // A stack of superellipse sections in metres. It is lofted into a body and
    // is also the surface that plates, straps and fittings are laid on.
    // Angles are degrees from the front (+z) toward +x.
    sealed class Form
    {
        public readonly float power;
        public readonly Vector4[] rows; // x: height, y: half-width, z: half-depth, w: forward offset

        public Form(float power, int refine, params (float y, float w, float d, float z)[] sections)
        {
            this.power = power;
            int n = sections.Length;
            var knots = new Vector4[n];
            bool rising = sections[n-1].y > sections[0].y;
            for (int i = 0; i < n; ++i)
            {
                var s = sections[rising ? i : n-1-i];
                knots[i] = new Vector4(s.y,s.w,s.d,s.z);
            }
            // Monotone cubic through the sections: rounds the outline without overshoot.
            var slope = new Vector4[n];
            for (int i = 0; i < n; ++i)
            {
                Vector4 before = i > 0 ? (knots[i]-knots[i-1])/(knots[i].x-knots[i-1].x) : default;
                Vector4 after = i < n-1 ? (knots[i+1]-knots[i])/(knots[i+1].x-knots[i].x) : default;
                if (i == 0) slope[i] = after;
                else if (i == n-1) slope[i] = before;
                else for (int c = 1; c < 4; ++c)
                    slope[i][c] = before[c]*after[c] > 0 ? 2*before[c]*after[c]/(before[c]+after[c]) : 0;
            }
            var list = new List<Vector4>();
            for (int i = 0; i < n-1; ++i)
            {
                float h = knots[i+1].x - knots[i].x;
                for (int k = 0; k < refine; ++k)
                {
                    float t = (float)k/refine, t2 = t*t, t3 = t2*t;
                    Vector4 r = (2*t3-3*t2+1)*knots[i] + (t3-2*t2+t)*h*slope[i] + (3*t2-2*t3)*knots[i+1] + (t3-t2)*h*slope[i+1];
                    r.x = knots[i].x + t*h;
                    list.Add(r);
                }
            }
            list.Add(knots[n-1]);
            rows = list.ToArray();
        }

        public static Form Orb(float w, float h, float d, float z = 0)
        {
            var rows = new (float,float,float,float)[9];
            for (int i = 0; i < 9; ++i)
            {
                float lat = (i-4)*20*Mathf.Deg2Rad;
                rows[i] = (h*Mathf.Sin(lat), w*Mathf.Cos(lat), d*Mathf.Cos(lat), z);
            }
            return new Form(1,1,rows);
        }

        public Vector4 Row(float y)
        {
            int i = 1;
            while (i < rows.Length-1 && rows[i].x < y) ++i;
            return Vector4.LerpUnclamped(rows[i-1],rows[i],Mathf.Clamp01((y - rows[i-1].x)/(rows[i].x - rows[i-1].x)));
        }

        public static Vector3 Rim(Vector4 r, float power, float radians)
        {
            float s = Mathf.Sin(radians), c = Mathf.Cos(radians);
            return new Vector3(r.y*Mathf.Sign(s)*Mathf.Pow(Mathf.Abs(s),power), r.x,
                               r.w + r.z*Mathf.Sign(c)*Mathf.Pow(Mathf.Abs(c),power));
        }

        public Vector3 Normal(float y, float degrees)
        {
            const float da = 3*Mathf.Deg2Rad, dy = .004f;
            float a = degrees*Mathf.Deg2Rad;
            Vector4 here = Row(y);
            Vector3 across = Rim(here,power,a+da) - Rim(here,power,a-da);
            Vector3 along = Rim(Row(y+dy),power,a) - Rim(Row(y-dy),power,a);
            return Vector3.Cross(across,along).normalized;
        }

        public Vector3 At(float y, float degrees, float lift = 0)
        {
            Vector3 p = Rim(Row(y),power,degrees*Mathf.Deg2Rad);
            return lift == 0 ? p : p + Normal(y,degrees)*lift;
        }
    }

    // Collects the parts worn by one bone into a single mesh, one submesh per
    // finish. Each part keeps its own vertices, so its edges stay crisp.
    sealed class Clay
    {
        readonly List<Vector3> points = new();
        readonly List<Material> finishes = new();
        readonly List<List<int>> faces = new();
        public Func<Vector3,Vector3> warp;
        List<int> cut;
        int mark, origin;

        void Begin(Material finish)
        {
            int slot = finishes.IndexOf(finish);
            if (slot < 0)
            {
                slot = finishes.Count;
                finishes.Add(finish);
                faces.Add(new List<int>());
            }
            cut = faces[slot];
            mark = cut.Count;
            origin = points.Count;
        }

        int Add(Vector3 p)
        {
            points.Add(warp == null ? p : warp(p));
            return points.Count-1;
        }

        void Tri(int a, int b, int c) { cut.Add(a); cut.Add(b); cut.Add(c); }
        void Quad(int a, int b, int c, int d) { Tri(a,b,c); Tri(a,c,d); }

        void Flip()
        {
            for (int i = mark; i < cut.Count; i += 3) (cut[i+1],cut[i+2]) = (cut[i+2],cut[i+1]);
        }

        // A closed solid faces outward whichever way its sections were wound.
        void Close()
        {
            float volume = 0;
            Vector3 o = points[origin];
            for (int i = mark; i < cut.Count; i += 3)
                volume += Vector3.Dot(points[cut[i]]-o,Vector3.Cross(points[cut[i+1]]-o,points[cut[i+2]]-o));
            if (volume < 0) Flip();
        }

        void Rings(Material finish, IList<Vector4> rows, float power, int n, Vector3 at, Quaternion turn, float lift = 0)
        {
            Begin(finish);
            int first = points.Count;
            foreach (Vector4 r in rows)
            {
                var grown = new Vector4(r.x,r.y+lift,r.z+lift,r.w);
                for (int i = 0; i < n; ++i) Add(at + turn*Form.Rim(grown,power,2*Mathf.PI*i/n));
            }
            for (int row = 1; row < rows.Count; ++row)
                for (int i = 0; i < n; ++i)
                {
                    int a = first + (row-1)*n + i, b = first + (row-1)*n + (i+1)%n;
                    Quad(a,b,b+n,a+n);
                }
            int top = points.Count - n;
            for (int j = 1; j < n-1; ++j)
            {
                Tri(first,first+j+1,first+j);
                Tri(top,top+j,top+j+1);
            }
            Close();
        }

        public void Loft(Material finish, Form form, int n = 16, float lift = 0) =>
            Rings(finish,form.rows,form.power,n,default,Quaternion.identity,lift);

        // Channel quilting: a sleeve over part of a form with alternately padded rows.
        public void Quilt(Material finish, Form form, float y0, float y1, int ribs, float lift, float puff, int n = 16)
        {
            var rows = new List<Vector4>();
            for (int k = 0; k <= ribs*2; ++k)
            {
                Vector4 r = form.Row(Mathf.Lerp(y0,y1,k/(ribs*2f)));
                float grow = lift + (k%2 == 1 ? puff : 0);
                rows.Add(new Vector4(r.x,r.y+grow,r.z+grow,r.w));
            }
            Rings(finish,rows,form.power,n,default,Quaternion.identity);
        }

        // Accordion joint cover. round 1 is a ball, 0 a ribbed cylinder.
        public void Bellows(Material finish, Vector3 at, float w, float d, float h, int ribs, int n = 16, float round = 1)
        {
            var rows = new List<Vector4>();
            for (int k = 0; k <= ribs*2; ++k)
            {
                float t = k/(float)ribs - 1;
                float s = Mathf.Sqrt(1 - .8f*round*t*t) * (k%2 == 1 ? 1 : .88f);
                rows.Add(new Vector4(t*h/2,w*s,d*s,0));
            }
            Rings(finish,rows,1,n,at,Quaternion.identity);
        }

        public void Ball(Material finish, Vector3 at, Vector3 radii, int n = 10) =>
            Rings(finish,Form.Orb(radii.x,radii.y,radii.z).rows,1,n,at,Quaternion.identity);

        // Chamfered box; turn carries its local axes.
        public void Block(Material finish, Vector3 at, Vector3 size, Quaternion? turn = null, float power = .4f, int n = 8)
        {
            float w = size.x/2, h = size.y/2, d = size.z/2, b = .22f*Mathf.Min(w,Mathf.Min(h,d));
            var rows = new[] { new Vector4(-h,w-b,d-b,0), new Vector4(b-h,w,d,0), new Vector4(h-b,w,d,0), new Vector4(h,w-b,d-b,0) };
            Rings(finish,rows,power,n,at,turn ?? Quaternion.identity);
        }

        public void Drum(Material finish, Vector3 at, Vector3 axis, float radius, float length, int n = 12)
        {
            float h = length/2, b = Mathf.Min(.25f*radius,.4f*h);
            var rows = new[] { new Vector4(-h,radius-b,radius-b,0), new Vector4(b-h,radius,radius,0),
                               new Vector4(h-b,radius,radius,0), new Vector4(h,radius-b,radius-b,0) };
            Rings(finish,rows,1,n,at,Quaternion.FromToRotation(Vector3.up,axis));
        }

        // Block seated on a form, its depth along the surface normal.
        public void Stud(Material finish, Form form, float y, float degrees, float lift, Vector3 size, float power = .4f) =>
            Block(finish,form.At(y,degrees,lift),size,Quaternion.LookRotation(form.Normal(y,degrees),Vector3.up),power);

        // An open sheet whose rim drops by bevel above a skirt of the given depth.
        // The surface returns a point and its outward normal for u, v in 0…1.
        public void Patch(Material finish, int nu, int nv, Func<float,float,(Vector3 p, Vector3 n)> surface,
                          float thick, float bevel, float edge = .1f, bool back = false)
        {
            Begin(finish);
            int first = points.Count, cols = nu+1, count = cols*(nv+1);
            float At(int i, int n) => i == 0 ? 0 : i == n ? 1 : edge + (1-2*edge)*(i-1)/(n-2);
            var top = new Vector3[count];
            var under = new Vector3[count];
            var normal = new Vector3[count];
            for (int j = 0; j <= nv; ++j)
                for (int i = 0; i <= nu; ++i)
                {
                    var (p,n) = surface(At(i,nu),At(j,nv));
                    bool rim = i == 0 || i == nu || j == 0 || j == nv;
                    int at = j*cols+i;
                    normal[at] = n;
                    under[at] = p - n*thick;
                    top[at] = rim ? p - n*bevel : p;
                    Add(top[at]);
                }
            for (int j = 0; j < nv; ++j)
                for (int i = 0; i < nu; ++i)
                {
                    int a = first + j*cols + i;
                    Quad(a,a+1,a+1+cols,a+cols);
                }
            var loop = new List<int>();
            for (int i = 0; i < nu; ++i) loop.Add(i);
            for (int j = 0; j < nv; ++j) loop.Add(j*cols+nu);
            for (int i = nu; i > 0; --i) loop.Add(nv*cols+i);
            for (int j = nv; j > 0; --j) loop.Add(j*cols);
            int wall = points.Count;
            foreach (int at in loop) { Add(top[at]); Add(under[at]); }
            for (int k = 0; k < loop.Count; ++k)
            {
                int a = wall + 2*k, b = wall + 2*((k+1)%loop.Count);
                Tri(a,a+1,b);
                Tri(b,a+1,b+1);
            }
            if (back)
            {
                int below = points.Count;
                foreach (Vector3 p in under) Add(p);
                for (int j = 0; j < nv; ++j)
                    for (int i = 0; i < nu; ++i)
                    {
                        int a = below + j*cols + i;
                        Quad(a,a+cols,a+1+cols,a+1);
                    }
            }
            int mid = (nv/2)*cols + nu/2;
            if (Vector3.Dot(Vector3.Cross(top[mid+1]-top[mid-1],top[mid+cols]-top[mid-cols]),normal[mid]) < 0) Flip();
        }

        // Shaped plate on a form. map turns u, v into (height, degrees). The
        // plate is thick above whatever layer it is seated on; its rim stays
        // clear of that layer and its skirt sinks into it.
        public void Plate(Material finish, Form form, int nu, int nv, Func<float,float,(float y, float a)> map,
                          float seat, float thick, float edge = .1f) =>
            Patch(finish,nu,nv,(u,v) =>
            {
                var (y,a) = map(u,v);
                Vector3 n = form.Normal(y,a);
                return (form.At(y,a) + n*(seat+thick),n);
            },thick + .003f,thick*.5f,edge);

        // Extrudes a profile (side, up) along a path. Repeat a profile point for a hard corner.
        public void Sweep(Material finish, IList<Vector3> path, IList<Vector3> ups, Vector2[] profile,
                          bool loop = false, Func<int,Vector2> scale = null)
        {
            Begin(finish);
            int first = points.Count, count = path.Count, k = profile.Length;
            for (int i = 0; i < count; ++i)
            {
                Vector3 ahead = path[loop ? (i+1)%count : Mathf.Min(i+1,count-1)] - path[loop ? (i+count-1)%count : Mathf.Max(i-1,0)];
                Vector3 side = Vector3.Cross(ups[i],ahead).normalized;
                Vector3 up = Vector3.Cross(ahead,side).normalized;
                Vector2 s = scale?.Invoke(i) ?? Vector2.one;
                foreach (Vector2 q in profile) Add(path[i] + side*(q.x*s.x) + up*(q.y*s.y));
            }
            for (int i = 0; i < (loop ? count : count-1); ++i)
                for (int j = 0; j < k; ++j)
                {
                    int a = first + i*k + j, b = first + i*k + (j+1)%k;
                    int c = first + ((i+1)%count)*k + (j+1)%k, d = first + ((i+1)%count)*k + j;
                    Quad(a,b,c,d);
                }
            if (!loop)
            {
                int end = points.Count - k;
                for (int j = 1; j < k-1; ++j)
                {
                    Tri(first,first+j+1,first+j);
                    Tri(end,end+j,end+j+1);
                }
            }
            Close();
        }

        public void Tube(Material finish, int sides, params (Vector3 at, float radius)[] path)
        {
            var line = new Vector3[path.Length];
            var ups = new Vector3[path.Length];
            for (int i = 0; i < path.Length; ++i) line[i] = path[i].at;
            Vector3 start = line[1] - line[0];
            Vector3 up = Vector3.Cross(start,Mathf.Abs(start.normalized.y) < .9f ? Vector3.up : Vector3.right);
            for (int i = 0; i < line.Length; ++i)
            {
                Vector3 ahead = (line[Mathf.Min(i+1,line.Length-1)] - line[Mathf.Max(i-1,0)]).normalized;
                ups[i] = up = (up - ahead*Vector3.Dot(up,ahead)).normalized;
            }
            var ring = new Vector2[sides];
            for (int j = 0; j < sides; ++j) ring[j] = new Vector2(Mathf.Cos(2*Mathf.PI*j/sides),Mathf.Sin(2*Mathf.PI*j/sides));
            Sweep(finish,line,ups,ring,false,i => Vector2.one*path[i].radius);
        }

        static Vector2[] Band(float width, float thick)
        {
            float w = width/2, t = thick/2;
            return new[] { new Vector2(-w,-t), new Vector2(w,-t), new Vector2(w,-t), new Vector2(w,t),
                           new Vector2(w,t), new Vector2(-w,t), new Vector2(-w,t), new Vector2(-w,-t) };
        }

        static void Trace(Form form, float lift, int steps, (float y, float a)[] route, List<Vector3> path, List<Vector3> ups)
        {
            for (int i = 0; i < route.Length-1; ++i)
                for (int k = i == 0 ? 0 : 1; k <= steps; ++k)
                {
                    float y = Mathf.Lerp(route[i].y,route[i+1].y,(float)k/steps), a = Mathf.Lerp(route[i].a,route[i+1].a,(float)k/steps);
                    Vector3 n = form.Normal(y,a);
                    path.Add(form.At(y,a) + n*lift);
                    ups.Add(n);
                }
        }

        // Webbing laid over a form through (height, degrees) waypoints.
        public void Strap(Material finish, Form form, float width, float thick, float lift, int steps, params (float y, float a)[] route)
        {
            var path = new List<Vector3>();
            var ups = new List<Vector3>();
            Trace(form,lift + thick/2,steps,route,path,ups);
            Sweep(finish,path,ups,Band(width,thick));
        }

        // Round cord laid over a form: laces, piping, cable.
        public void Cord(Material finish, Form form, float radius, float lift, int steps, params (float y, float a)[] route)
        {
            var path = new List<Vector3>();
            var ups = new List<Vector3>();
            Trace(form,lift + radius,steps,route,path,ups);
            var ring = new Vector2[6];
            for (int j = 0; j < 6; ++j) ring[j] = radius*new Vector2(Mathf.Cos(Mathf.PI*j/3),Mathf.Sin(Mathf.PI*j/3));
            Sweep(finish,path,ups,ring);
        }

        // Closed strap around a form at one height.
        public void Belt(Material finish, Form form, float y, float width, float thick, float lift, int n = 20)
        {
            var path = new List<Vector3>();
            var ups = new List<Vector3>();
            for (int i = 0; i < n; ++i)
            {
                Vector3 normal = form.Normal(y,360f*i/n);
                path.Add(form.At(y,360f*i/n) + normal*(lift + thick/2));
                ups.Add(normal);
            }
            Sweep(finish,path,ups,Band(width,thick),true);
        }

        // Rebuilds what is already modelled at a new place, e.g. a roll lying across the pack.
        public void Move(int from, Vector3 at, Quaternion turn)
        {
            for (int i = from; i < points.Count; ++i) points[i] = at + turn*points[i];
        }

        public int Count => points.Count;

        public (Mesh mesh, Material[] finishes) Bake(string name)
        {
            var mesh = new Mesh { name = name };
            mesh.SetVertices(points);
            mesh.subMeshCount = faces.Count;
            for (int i = 0; i < faces.Count; ++i) mesh.SetTriangles(faces[i],i);
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            const string file = Surveyor.Folder + "Shells.asset";
            if (AssetDatabase.LoadAssetAtPath<Mesh>(file)) AssetDatabase.AddObjectToAsset(mesh,file);
            else AssetDatabase.CreateAsset(mesh,file);
            return (mesh,finishes.ToArray());
        }
    }
}
