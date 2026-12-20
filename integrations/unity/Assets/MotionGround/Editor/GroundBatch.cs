using System;
using System.IO;
using UnityEngine;

namespace MotionGround.Editor
{
    static class GroundBatch
    {
        [Serializable] sealed class Take
        {
            public string id, file;
            public int frames, chains, looped, blend;
            public double maxRoot, maxLimb, hz;
            public bool preserveRoll;
            public string hint;
        }
        [Serializable] sealed class Manifest { public string digest; public Take[] cases; }
        [Serializable] sealed class Result
        {
            public string digest, version;
            public int values, cases;
            public double maxError;
            public bool ok;
        }
        public static void Check(string directory)
        {
            var manifest = JsonUtility.FromJson<Manifest>(File.ReadAllText(Path.Combine(directory, "batch.json")));
            var result = new Result { digest = manifest.digest, version = Application.unityVersion };
            foreach (var t in manifest.cases)
            {
                var expected = new double[t.frames * t.chains * GroundSolver.Stride];
                var bytes = File.ReadAllBytes(Path.Combine(directory,t.file));
                int count = t.hint == "path" ? t.frames * 2 : t.hint == "velocity" ? 2 : t.hint == "pivot" ? 1 : 0;
                if (bytes.Length != (expected.Length + count) * sizeof(double)) throw new InvalidDataException(t.id);
                int observationBytes = expected.Length * sizeof(double);
                Buffer.BlockCopy(bytes,0,expected,0,observationBytes);
                var hint = count > 0 ? new double[count] : null;
                if (count > 0) Buffer.BlockCopy(bytes,observationBytes,hint,0,count * sizeof(double));
                var actual = new double[expected.Length];
                for (int i = 0; i < actual.Length; i += GroundSolver.Stride)
                    Array.Copy(expected,i,actual,i,17);
                GroundSolver.Solve(actual,t.chains,t.looped == 1,GroundSolver.Mode.RootAndIK,t.blend,t.maxRoot,t.maxLimb,
                    detectHz: t.hz == 0 ? (double?)null : t.hz, preserveRoll: t.preserveRoll,
                    velocityDelta: t.hint == "velocity" ? (hint[0],hint[1]) : ((double,double)?)null,
                    pathDelta: t.hint == "path" ? hint : null,
                    pivotOffset: t.hint == "pivot" ? hint[0] : (double?)null);
                for (int i = 0; i < actual.Length; i += GroundSolver.Stride)
                    for (int j = 17; j < GroundSolver.Stride; ++j)
                    {
                        double diff = Math.Abs(actual[i+j] - expected[i+j]);
                        if (!(diff <= 1e-8)) throw new InvalidDataException($"{t.id} offset {i+j}: {diff}");
                        result.maxError = Math.Max(result.maxError, diff);
                        ++result.values;
                    }
                ++result.cases;
            }
            result.ok = true;
            File.WriteAllText(Environment.GetEnvironmentVariable("MG_BATCH_REPORT"),JsonUtility.ToJson(result));
        }
    }
}
