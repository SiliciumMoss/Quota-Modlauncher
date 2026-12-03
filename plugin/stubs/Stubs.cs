// Compile-only stand-ins for the slice of the BepInEx and Unity APIs the scanner uses.
// Used for offline syntax/type checking (dotnet build -p:QuotaStubs=true). Never shipped.
#pragma warning disable
using System;
using System.Collections;
using System.Collections.Generic;

namespace BepInEx
{
    [AttributeUsage(AttributeTargets.Class)] public class BepInPlugin : Attribute { public BepInPlugin(string guid, string name, string version) { } }
    public class BaseUnityPlugin : UnityEngine.MonoBehaviour { protected Logging.ManualLogSource Logger => null; public Configuration.ConfigFile Config => null; }
    public static class Paths { public static string BepInExRootPath => ""; }
    public class PluginInfo { public BepInPlugin Metadata2; public Meta Metadata; public class Meta { public string GUID, Name; public Version Version; } }
}
namespace BepInEx.Bootstrap { public static class Chainloader { public static Dictionary<string, PluginInfo> PluginInfos = new Dictionary<string, PluginInfo>(); } }
namespace BepInEx.Configuration
{
    public class ConfigEntry<T> { public T Value { get; set; } }
    public class ConfigFile { public ConfigEntry<T> Bind<T>(string section, string key, T def, string description) => null; }
}
namespace BepInEx.Logging { public class ManualLogSource { public void LogInfo(object o) { } public void LogError(object o) { } public void LogDebug(object o) { } public void LogWarning(object o) { } } }

namespace UnityEngine
{
    public enum HideFlags { None = 0, HideAndDontSave = 61 }
    public class Object
    {
        public string name;
        public HideFlags hideFlags;
        public static void Destroy(Object o) { }
        public static void DontDestroyOnLoad(Object o) { }
        public static T Instantiate<T>(T o, Transform parent) where T : Object => o;
        public static Object FindObjectOfType(Type t) => null;
    }
    public class Component : Object
    {
        public GameObject gameObject; public Transform transform;
        public T GetComponent<T>() => default; public Component GetComponent(Type t) => null;
    }
    public class Behaviour : Component { public bool enabled; }
    public class MonoBehaviour : Behaviour { public Coroutine StartCoroutine(IEnumerator e) => null; }
    public class Coroutine { }
    public class YieldInstruction { }
    public class WaitForSeconds : YieldInstruction { public WaitForSeconds(float s) { } }
    public class GameObject : Object
    {
        public GameObject(string name) { }
        public Transform transform; public bool activeSelf; public int layer;
        public void SetActive(bool v) { }
        public T AddComponent<T>() where T : Component => default;
        public T GetComponent<T>() => default;
        public Component GetComponent(Type t) => null;
        public Component GetComponentInChildren(Type t, bool includeInactive) => null;
        public T[] GetComponentsInChildren<T>(bool includeInactive) => new T[0];
    }
    public class Transform : Component, IEnumerable
    {
        public Transform parent; public Vector3 position; public Quaternion rotation;
        public Matrix4x4 localToWorldMatrix, worldToLocalMatrix;
        public IEnumerator GetEnumerator() => null;
    }
    public struct Vector2 { public float x, y; public Vector2(float x, float y) { this.x = x; this.y = y; } public static Vector2 zero => default; }
    public struct Vector3
    {
        public float x, y, z; public Vector3(float x, float y, float z) { this.x = x; this.y = y; this.z = z; }
        public static Vector3 one => default; public static Vector3 up => default; public Vector3 normalized => this;
        public static Vector3 Min(Vector3 a, Vector3 b) => a; public static Vector3 Max(Vector3 a, Vector3 b) => a;
        public static Vector3 operator *(Vector3 a, float f) => a;
    }
    public struct Quaternion { }
    public struct Color { public float r, g, b, a; public static Color white => default; }
    public struct Rect { public float x, y, width, height; public Rect(float x, float y, float w, float h) { this.x = x; this.y = y; width = w; height = h; } }
    public struct Matrix4x4
    {
        public static Matrix4x4 operator *(Matrix4x4 a, Matrix4x4 b) => a;
        public Vector3 MultiplyPoint3x4(Vector3 v) => v; public Vector3 MultiplyVector(Vector3 v) => v;
        public static Matrix4x4 TRS(Vector3 p, Quaternion q, Vector3 s) => default;
    }
    public static class Mathf
    {
        public static int Max(int a, int b) => a; public static float Max(float a, float b) => a; public static int Min(int a, int b) => a; public static float Min(float a, float b) => a;
        public static float Clamp(float v, float a, float b) => v; public static int RoundToInt(float f) => 0;
        public static float HalfToFloat(ushort v) => 0;
    }
    public struct LayerMask { public static string LayerToName(int layer) => ""; }
    public enum MeshTopology { Triangles = 0, Quads = 2, Lines = 3, LineStrip = 4, Points = 5 }
    public class GraphicsBuffer : IDisposable
    {
        [Flags] public enum Target { Vertex = 1, Index = 2, Raw = 32 }
        public int count, stride;
        public void GetData(Array data) { }
        public void Dispose() { }
    }
    public static class Application { public static string version => ""; }
    public class Renderer : Component { public bool enabled; public Material[] sharedMaterials; public UnityEngine.Rendering.ShadowCastingMode shadowCastingMode; }
    public class MeshRenderer : Renderer { }
    public class SkinnedMeshRenderer : Renderer { public Mesh sharedMesh; public void BakeMesh(Mesh m, bool useScale) { } }
    public class MeshFilter : Component { public Mesh sharedMesh; }
    public class Mesh : Object
    {
        public Vector3[] vertices, normals; public Vector2[] uv; public int subMeshCount; public bool isReadable; public int vertexCount;
        public int[] GetTriangles(int s) => new int[0];
        public GraphicsBuffer.Target vertexBufferTarget, indexBufferTarget;
        public UnityEngine.Rendering.IndexFormat indexFormat;
        public GraphicsBuffer GetVertexBuffer(int i) => null; public GraphicsBuffer GetIndexBuffer() => null;
        public UnityEngine.Rendering.VertexAttributeDescriptor[] GetVertexAttributes() => new UnityEngine.Rendering.VertexAttributeDescriptor[0];
        public int GetVertexBufferStride(int stream) => 0; public int GetVertexAttributeOffset(UnityEngine.Rendering.VertexAttribute a) => 0;
        public UnityEngine.Rendering.SubMeshDescriptor GetSubMesh(int i) => default;
    }
    public class Material : Object { public bool HasProperty(string n) => false; public Texture GetTexture(string n) => null; public Color GetColor(string n) => default; }
    public class Texture : Object { public int width, height; }
    public enum TextureFormat { RGBA32 = 4 }
    public class Texture2D : Texture { public Texture2D(int w, int h, TextureFormat f, bool mip) { } public void ReadPixels(Rect r, int x, int y) { } public void Apply() { } }
    public enum RenderTextureFormat { ARGB32 = 0 }
    public enum RenderTextureReadWrite { sRGB = 2 }
    public class RenderTexture : Texture
    {
        public static RenderTexture active;
        public static RenderTexture GetTemporary(int w, int h, int d, RenderTextureFormat f, RenderTextureReadWrite rw) => null;
        public static void ReleaseTemporary(RenderTexture rt) { }
    }
    public static class Graphics { public static void Blit(Texture src, RenderTexture dst) { } }
    public static class ImageConversion { public static byte[] EncodeToPNG(Texture2D t) => null; }
    public class Sprite : Object { public Texture2D texture; public Rect textureRect; }
    public class LODGroup : Component { public LOD[] GetLODs() => null; }
    public struct LOD { public Renderer[] renderers; }
}
namespace UnityEngine.Rendering
{
    public enum ShadowCastingMode { Off, On, TwoSided, ShadowsOnly }
    public enum IndexFormat { UInt16, UInt32 }
    public enum VertexAttribute { Position, Normal, Tangent, Color, TexCoord0 }
    public enum VertexAttributeFormat { Float32, Float16, UNorm8, SNorm8, UNorm16, SNorm16, UInt8, SInt8, UInt16, SInt16, UInt32, SInt32 }
    public struct VertexAttributeDescriptor { public VertexAttribute attribute; public VertexAttributeFormat format; public int dimension; public int stream; }
    public struct SubMeshDescriptor { public int indexStart, indexCount, baseVertex; public MeshTopology topology; }
}
namespace UnityEngine.SceneManagement
{
    public struct Scene { }
    public enum LoadSceneMode { Single, Additive }
    public static class SceneManager { public static event Action<Scene, LoadSceneMode> sceneLoaded; }
}
