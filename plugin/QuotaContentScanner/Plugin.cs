// Quota Content Scanner
// Records the creatures, moons, items and cosmetics the game has loaded (base game and mods)
// into <profile>/.quota/content/ for Quota's Content tab: content.json, item/suit images and
// GLB models. Reads game data through reflection so it keeps working across game updates.
// Runs once per change of the mod list, a few seconds after you load into the ship.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text;
using BepInEx;
using BepInEx.Bootstrap;
using BepInEx.Configuration;
using BepInEx.Logging;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;

namespace QuotaContentScanner
{
    [BepInPlugin(Guid, Name, Version)]
    public class Plugin : BaseUnityPlugin
    {
        public const string Guid = "io.quota.contentscanner", Name = "Quota Content Scanner", Version = "1.2.0";
        internal static ManualLogSource Log;
        internal static ConfigEntry<bool> Enabled, ExportModels, ForceRescan;
        internal static ConfigEntry<int> MaxVertices, TextureSize;

        private void Awake()
        {
            Log = Logger;
            Enabled = Config.Bind("General", "Enabled", true, "Scan content when you load into the ship.");
            ExportModels = Config.Bind("General", "ExportModels", true, "Save 3D models for Quota's viewer.");
            ForceRescan = Config.Bind("General", "ForceRescan", false, "Scan on every visit to the ship, even when mods haven't changed.");
            MaxVertices = Config.Bind("Models", "MaxVertices", 150000, "Skip models with more vertices than this.");
            TextureSize = Config.Bind("Models", "TextureSize", 512, "Largest texture size saved with models and images.");
            var host = new GameObject("QuotaContentScanner");
            DontDestroyOnLoad(host);
            host.hideFlags = HideFlags.HideAndDontSave;
            host.AddComponent<ScanRunner>();
            Log.LogInfo("Ready. Content is scanned when you load into the ship.");
        }
    }

    public class ScanRunner : MonoBehaviour
    {
        private bool running, done;
        private void OnEnable() { SceneManager.sceneLoaded += OnScene; }
        private void OnDisable() { SceneManager.sceneLoaded -= OnScene; }
        private void OnScene(Scene scene, LoadSceneMode mode)
        {
            if (!Plugin.Enabled.Value || running || done) return;
            StartCoroutine(WaitAndScan());
        }

        private IEnumerator WaitAndScan()
        {
            running = true;
            var sorType = R.FindType("StartOfRound");
            float waited = 0;
            while (R.Get(sorType, "Instance") == null && waited < 20f) { waited += 1f; yield return new WaitForSeconds(1f); }
            if (R.Get(sorType, "Instance") == null) { running = false; yield break; }
            yield return new WaitForSeconds(5f); // let content mods finish registering
            IEnumerator steps = null;
            try { steps = new Scanner().Run(); }
            catch (Exception e) { Plugin.Log.LogError("Scan could not start: " + e); }
            while (steps != null)
            {
                object current;
                try { if (!steps.MoveNext()) break; current = steps.Current; }
                catch (Exception e) { Plugin.Log.LogError("Scan failed: " + e); break; }
                yield return current;
            }
            running = false;
            done = true;
        }
    }

    // ------------------------------------------------------------------ scanning

    internal class Scanner
    {
        private string outDir, imgDir, modelDir;
        private readonly Dictionary<object, string> source = new Dictionary<object, string>(RefEq.Instance);
        private int modelsSaved, modelsSkipped;

        public IEnumerator Run()
        {
            string profileDir = Directory.GetParent(Paths.BepInExRootPath).FullName;
            outDir = Path.Combine(profileDir, ".quota", "content");
            imgDir = Path.Combine(outDir, "images");
            modelDir = Path.Combine(outDir, "models");
            string signature = Signature();
            string sigFile = Path.Combine(outDir, "signature.txt");
            if (!Plugin.ForceRescan.Value && File.Exists(sigFile) && File.ReadAllText(sigFile) == signature && File.Exists(Path.Combine(outDir, "content.json")))
            {
                Plugin.Log.LogInfo("Mods unchanged since the last scan. Nothing to do.");
                yield break;
            }
            // Start clean, so nothing from an earlier scan is left behind.
            foreach (var d in new[] { imgDir, modelDir }) { try { if (Directory.Exists(d)) Directory.Delete(d, true); } catch { } }
            Directory.CreateDirectory(imgDir);
            Directory.CreateDirectory(modelDir);
            Plugin.Log.LogInfo("Scanning content…");
            var started = DateTime.UtcNow;
            BuildAttribution();

            object sor = R.Get(R.FindType("StartOfRound"), "Instance");
            object terminal = UnityEngine.Object.FindObjectOfType(R.FindType("Terminal"));
            object roundManager = R.Get(R.FindType("RoundManager"), "Instance");
            var levels = R.List(sor, "levels").ToList();

            // ---- lookups from the terminal
            var bestiary = new Dictionary<int, string>();
            var bestiaryNames = new Dictionary<int, string>();
            foreach (var node in R.List(terminal, "enemyFiles"))
            {
                int id = R.Int(node, "creatureFileID", -1);
                if (id >= 0) { bestiary[id] = Clean(R.Str(node, "displayText")); bestiaryNames[id] = R.Str(node, "creatureName"); }
            }
            var routePrice = new Dictionary<int, int>();
            foreach (var kw in R.List(R.Get(terminal, "terminalNodes"), "allKeywords"))
            {
                if (!string.Equals(R.Str(kw, "word"), "route", StringComparison.OrdinalIgnoreCase)) continue;
                foreach (var cn in R.List(kw, "compatibleNouns"))
                {
                    var result = R.Get(cn, "result");
                    int level = R.Int(result, "displayPlanetInfo", -1);
                    if (level >= 0) routePrice[level] = R.Int(result, "itemCost", 0);
                }
            }
            var storeItems = new HashSet<object>(R.List(terminal, "buyableItemsList"), RefEq.Instance);
            float scrapMultiplier = R.Float(roundManager, "scrapValueMultiplier", 0.4f);

            // ---- moons
            var moons = new List<object>();
            var creatures = new Dictionary<object, Dictionary<string, object>>(RefEq.Instance);
            var itemSpawns = new Dictionary<object, List<object>>(RefEq.Instance);
            foreach (var level in levels)
            {
                string moonName = R.Str(level, "PlanetName") ?? "Unknown moon";
                int levelId = R.Int(level, "levelID", -1);
                var moonCreatures = new List<object>();
                foreach (var (listName, where) in new[] { ("Enemies", "inside"), ("OutsideEnemies", "outside"), ("DaytimeEnemies", "daytime") })
                {
                    foreach (var spawn in R.List(level, listName))
                    {
                        var enemy = R.Get(spawn, "enemyType");
                        if (enemy == null) continue;
                        int rarity = R.Int(spawn, "rarity", 0);
                        if (!creatures.TryGetValue(enemy, out var info)) creatures[enemy] = info = NewCreature(enemy, where, bestiary, bestiaryNames);
                        if (rarity > 0) ((List<object>)info["spawns"]).Add(J.O("moon", moonName, "rarity", rarity, "where", where));
                        if (rarity > 0) moonCreatures.Add(J.O("name", R.Str(enemy, "enemyName"), "rarity", rarity, "where", where));
                    }
                }
                var moonItems = new List<object>();
                foreach (var spawn in R.List(level, "spawnableScrap"))
                {
                    var item = R.Get(spawn, "spawnableItem");
                    int rarity = R.Int(spawn, "rarity", 0);
                    if (item == null || rarity <= 0) continue;
                    moonItems.Add(J.O("name", R.Str(item, "itemName"), "rarity", rarity));
                    if (!itemSpawns.TryGetValue(item, out var l)) itemSpawns[item] = l = new List<object>();
                    l.Add(J.O("moon", moonName, "rarity", rarity));
                }
                var interiors = R.List(level, "dungeonFlowTypes").Select(f => (object)J.O("name", InteriorName(roundManager, R.Int(f, "id", -1)), "rarity", R.Int(f, "rarity", 0))).ToList();
                string slug = Slug("moon", moonName);
                moons.Add(J.O(
                    "id", slug, "name", moonName, "source", SourceOf(level, "Lethal Company"),
                    "risk", R.Str(level, "riskLevel"), "price", routePrice.TryGetValue(levelId, out var p) ? (object)p : null,
                    "description", Clean(R.Str(level, "LevelDescription")),
                    "weathers", R.List(level, "randomWeathers").Select(w => (object)R.Str(w, "weatherType")).Distinct().ToList(),
                    "scrap", J.O("min", R.Int(level, "minScrap", 0), "max", R.Int(level, "maxScrap", 0), "minValue", R.Int(level, "minTotalScrapValue", 0), "maxValue", R.Int(level, "maxTotalScrapValue", 0)),
                    "power", J.O("inside", R.Float(level, "maxEnemyPowerCount", 0), "outside", R.Float(level, "maxOutsideEnemyPowerCount", 0), "daytime", R.Float(level, "maxDaytimeEnemyPowerCount", 0)),
                    "hasTime", R.Bool(level, "planetHasTime", true),
                    "interiors", interiors, "creatures", moonCreatures, "items", moonItems.OrderByDescending(x => ((Dictionary<string, object>)x)["rarity"]).Take(30).ToList(),
                    "model", null));
                yield return null;
            }

            // ---- items
            var items = new List<object>();
            foreach (var item in R.List(R.Get(sor, "allItemsList"), "itemsList"))
            {
                string name = R.Str(item, "itemName");
                if (string.IsNullOrEmpty(name)) continue;
                bool isScrap = R.Bool(item, "isScrap", false);
                float weight = R.Float(item, "weight", 1f);
                string slug = Slug("item", name);
                string icon = SaveSprite(R.Get(item, "itemIcon") as Sprite, slug);
                items.Add(J.O(
                    "id", slug, "name", name, "source", SourceOf(item, "Lethal Company"), "scrap", isScrap,
                    "value", isScrap ? J.O("min", Mathf.RoundToInt(R.Int(item, "minValue", 0) * scrapMultiplier), "max", Mathf.RoundToInt(R.Int(item, "maxValue", 0) * scrapMultiplier)) : null,
                    "weight", Mathf.RoundToInt(Mathf.Clamp(weight - 1f, 0f, 100f) * 105f),
                    "twoHanded", R.Bool(item, "twoHanded", false), "conductive", R.Bool(item, "isConductiveMetal", false),
                    "battery", R.Bool(item, "requiresBattery", false), "weapon", R.Bool(item, "isDefensiveWeapon", false),
                    "store", storeItems.Contains(item) ? J.O("price", R.Int(item, "creditsWorth", 0)) : null,
                    "tooltips", R.List(item, "toolTips").Select(t => (object)t.ToString()).ToList(),
                    "spawns", itemSpawns.TryGetValue(item, out var sp) ? sp : new List<object>(),
                    "image", icon, "model", null));
                // models later, item references kept for that pass
            }
            // Most scrap shares one generic icon. Drop icons that many items share, so the model is shown instead.
            foreach (var g in items.Cast<Dictionary<string, object>>().Where(x => x["image"] is string).GroupBy(x => IconHash((string)x["image"])).Where(g => g.Key != null && g.Count() >= 3))
                foreach (var x in g) { try { File.Delete(Path.Combine(outDir, (string)x["image"])); } catch { } x["image"] = null; }
            yield return null;

            // ---- cosmetics & ship unlockables
            var cosmetics = new List<object>();
            foreach (var u in R.List(R.Get(sor, "unlockablesList"), "unlockables"))
            {
                string name = R.Str(u, "unlockableName");
                if (string.IsNullOrEmpty(name)) continue;
                int type = R.Int(u, "unlockableType", 1);
                string slug = Slug("cosmetic", name);
                string image = null;
                if (type == 0) image = SaveMaterialSwatch(R.Get(u, "suitMaterial") as Material, slug);
                var shopNode = R.Get(u, "shopSelectionNode");
                cosmetics.Add(J.O(
                    "id", slug, "name", name, "source", SourceOf(u, "Lethal Company"),
                    "type", type == 0 ? "suit" : (R.Get(u, "prefabObject") != null ? "furniture" : "upgrade"),
                    "price", shopNode != null ? (object)R.Int(shopNode, "itemCost", 0) : null,
                    "alwaysInStock", R.Bool(u, "alwaysInStock", false), "placeable", R.Bool(u, "IsPlaceable", false),
                    "image", image, "model", null));
            }
            yield return null;

            // ---- models (spread over frames)
            string playerModel = null;
            if (Plugin.ExportModels.Value)
            {
                // The crewmate body, so the Content tab can show each suit on it.
                try
                {
                    var player = R.Get(sor, "localPlayerController");
                    if (R.Get(player, "thisPlayerModel") is SkinnedMeshRenderer body)
                    {
                        // Relative to the player itself, so the crewmate stands upright.
                        var upright = player is Component pc ? pc.transform : body.transform;
                        var glb = Glb.ExportRenderers(new Renderer[] { body }, upright, Plugin.MaxVertices.Value, Plugin.TextureSize.Value);
                        if (glb != null) { File.WriteAllBytes(Path.Combine(modelDir, "player.glb"), glb); playerModel = "models/player.glb"; }
                    }
                }
                catch (Exception e) { Plugin.Log.LogDebug("Player model: " + e.Message); }
                yield return null;
                foreach (var kv in creatures) { kv.Value["model"] = SaveModel(R.Get(kv.Key, "enemyPrefab") as GameObject, (string)kv.Value["id"]); yield return null; }
                int i = 0;
                foreach (var level in levels) { ((Dictionary<string, object>)moons[i])["model"] = SaveModel(R.Get(level, "planetPrefab") as GameObject, (string)((Dictionary<string, object>)moons[i])["id"]); i++; yield return null; }
                i = 0;
                foreach (var item in R.List(R.Get(sor, "allItemsList"), "itemsList"))
                {
                    if (string.IsNullOrEmpty(R.Str(item, "itemName"))) continue;
                    var entry = (Dictionary<string, object>)items[i++];
                    entry["model"] = SaveModel(R.Get(item, "spawnPrefab") as GameObject, (string)entry["id"]);
                    yield return null;
                }
                i = 0;
                foreach (var u in R.List(R.Get(sor, "unlockablesList"), "unlockables"))
                {
                    if (string.IsNullOrEmpty(R.Str(u, "unlockableName"))) continue;
                    var entry = (Dictionary<string, object>)cosmetics[i++];
                    if ((string)entry["type"] == "furniture") entry["model"] = SaveModel(R.Get(u, "prefabObject") as GameObject, (string)entry["id"]);
                    yield return null;
                }
            }

            var doc = J.O(
                "format", "quota-content", "version", 1, "scannedAt", DateTime.UtcNow.ToString("o"),
                "game", J.O("version", R.Int(R.Get(R.FindType("GameNetworkManager"), "Instance"), "gameVersionNum", 0), "unity", Application.version),
                "scanner", Plugin.Version, "scrapValueMultiplier", scrapMultiplier, "playerModel", playerModel, "playerUpright", playerModel != null,
                "plugins", Chainloader.PluginInfos.Values.Select(pi => (object)J.O("guid", pi.Metadata.GUID, "name", pi.Metadata.Name, "version", pi.Metadata.Version.ToString())).ToList(),
                "creatures", creatures.Values.Cast<object>().ToList(), "moons", moons, "items", items, "cosmetics", cosmetics,
                "stats", J.O("models", modelsSaved, "modelsSkipped", modelsSkipped, "seconds", (DateTime.UtcNow - started).TotalSeconds));
            File.WriteAllText(Path.Combine(outDir, "content.json"), J.Write(doc));
            File.WriteAllText(sigFile, signature);
            Plugin.Log.LogInfo($"Scan finished: {creatures.Count} creatures, {moons.Count} moons, {items.Count} items, {cosmetics.Count} cosmetics, {modelsSaved} models ({modelsSkipped} couldn't be read).");
        }

        private Dictionary<string, object> NewCreature(object enemy, string where, Dictionary<int, string> bestiary, Dictionary<int, string> bestiaryNames)
        {
            string name = R.Str(enemy, "enemyName") ?? "Unknown creature";
            var prefab = R.Get(enemy, "enemyPrefab") as GameObject;
            int hp = -1, scanId = -1;
            if (prefab != null)
            {
                var ai = prefab.GetComponent(R.FindType("EnemyAI"));
                if (ai != null) hp = R.Int(ai, "enemyHP", -1);
                var scan = prefab.GetComponentInChildren(R.FindType("ScanNodeProperties"), true);
                if (scan != null) scanId = R.Int(scan, "creatureScanID", -1);
            }
            return J.O(
                "id", Slug("creature", name), "name", name, "source", SourceOf(enemy, "Lethal Company"),
                "where", R.Bool(enemy, "isDaytimeEnemy", false) ? "daytime" : R.Bool(enemy, "isOutsideEnemy", false) ? "outside" : where,
                "power", R.Float(enemy, "PowerLevel", 0), "maxCount", R.Int(enemy, "MaxCount", 0), "hp", hp >= 0 ? (object)hp : null,
                "canDie", R.Bool(enemy, "canDie", true), "stunnable", R.Bool(enemy, "canBeStunned", false),
                "bestiaryName", scanId >= 0 && bestiaryNames.TryGetValue(scanId, out var bn) ? bn : null,
                "bestiary", scanId >= 0 && bestiary.TryGetValue(scanId, out var text) ? text : null,
                "spawns", new List<object>(), "model", null);
        }

        // ---- attribution: which mod added what (LethalLib / LethalLevelLoader, read by reflection)
        private void BuildAttribution()
        {
            foreach (var asm in AppDomain.CurrentDomain.GetAssemblies())
            {
                string an = asm.GetName().Name;
                if (an != "LethalLib" && an != "LethalLevelLoader") continue;
                Type[] types;
                try { types = asm.GetTypes(); } catch (ReflectionTypeLoadException e) { types = e.Types.Where(t => t != null).ToArray(); }
                foreach (var t in types)
                {
                    foreach (var member in t.GetFields(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Static))
                    {
                        object value;
                        try { value = member.GetValue(null); } catch { continue; }
                        if (!(value is IEnumerable list) || value is string) continue;
                        int n = 0;
                        foreach (var el in list)
                        {
                            if (el == null || ++n > 5000) break;
                            string mod = ModNameOf(el);
                            if (mod == null) continue;
                            foreach (var key in new[] { "item", "Item", "enemy", "EnemyType", "SelectableLevel", "unlockable", "UnlockableItem", "spawnableItem", "enemyType" })
                            {
                                var target = R.Get(el, key);
                                if (target != null && !source.ContainsKey(target)) source[target] = mod;
                            }
                        }
                    }
                }
            }
        }
        private static string ModNameOf(object el)
        {
            var contentType = R.Str(el, "ContentType");
            if (contentType == "Vanilla") return "Lethal Company";
            foreach (var k in new[] { "modName", "ModName", "ContentSourceName" }) { var s = R.Str(el, k); if (!string.IsNullOrEmpty(s)) return s; }
            var ext = R.Get(el, "ExtendedMod");
            if (ext != null) { var s = R.Str(ext, "ModName"); var a = R.Str(ext, "AuthorName"); if (!string.IsNullOrEmpty(s)) return string.IsNullOrEmpty(a) ? s : a + "-" + s; }
            return null;
        }
        private string SourceOf(object o, string fallback) => source.TryGetValue(o, out var s) ? s : fallback == "Lethal Company" ? null : fallback;

        private static string InteriorName(object roundManager, int id)
        {
            try
            {
                if (R.Get(roundManager, "dungeonFlowTypes") is Array arr && id >= 0 && id < arr.Length)
                {
                    var el = arr.GetValue(id);
                    var flow = R.Get(el, "dungeonFlow") ?? el;
                    if (flow is UnityEngine.Object uo) return uo.name;
                }
            }
            catch { }
            return id >= 0 ? "Interior " + id : "Unknown interior";
        }

        // ---- images & models
        private string SaveSprite(Sprite s, string slug)
        {
            if (s == null || s.texture == null) return null;
            try { var png = Img.ToPng(s.texture, s.textureRect, Plugin.TextureSize.Value); if (png == null) return null; File.WriteAllBytes(Path.Combine(imgDir, slug + ".png"), png); return "images/" + slug + ".png"; }
            catch (Exception e) { Plugin.Log.LogDebug("Icon " + slug + ": " + e.Message); return null; }
        }
        private string IconHash(string rel)
        {
            try { using (var sha = System.Security.Cryptography.SHA1.Create()) return Convert.ToBase64String(sha.ComputeHash(File.ReadAllBytes(Path.Combine(outDir, rel)))); }
            catch { return null; }
        }
        private string SaveMaterialSwatch(Material m, string slug)
        {
            var tex = Img.BaseTexture(m);
            if (tex == null) return null;
            try { var png = Img.ToPng(tex, null, Plugin.TextureSize.Value); File.WriteAllBytes(Path.Combine(imgDir, slug + ".png"), png); return "images/" + slug + ".png"; }
            catch (Exception e) { Plugin.Log.LogDebug("Swatch " + slug + ": " + e.Message); return null; }
        }
        private string SaveModel(GameObject prefab, string slug)
        {
            if (prefab == null) return null;
            try
            {
                var glb = Glb.Export(prefab, Plugin.MaxVertices.Value, Plugin.TextureSize.Value);
                if (glb == null) { modelsSkipped++; return null; }
                File.WriteAllBytes(Path.Combine(modelDir, slug + ".glb"), glb);
                modelsSaved++;
                return "models/" + slug + ".glb";
            }
            catch (Exception e) { modelsSkipped++; Plugin.Log.LogDebug("Model " + slug + ": " + e.Message); return null; }
        }

        private static string Signature()
        {
            var sb = new StringBuilder(Plugin.Version + "|" + Application.version);
            foreach (var pi in Chainloader.PluginInfos.Values.OrderBy(p => p.Metadata.GUID)) sb.Append('|').Append(pi.Metadata.GUID).Append('@').Append(pi.Metadata.Version);
            return sb.ToString();
        }
        private static string Slug(string kind, string name)
        {
            var sb = new StringBuilder(kind + "-");
            foreach (char c in (name ?? "x").ToLowerInvariant()) sb.Append(char.IsLetterOrDigit(c) ? c : '-');
            return sb.ToString().Trim('-');
        }
        private static string Clean(string s) => s?.Replace("\r", "").Trim();
    }

    // ------------------------------------------------------------------ images

    internal static class Img
    {
        public static Texture BaseTexture(Material m)
        {
            if (m == null) return null;
            foreach (var p in new[] { "_BaseColorMap", "_MainTex", "_BaseMap" })
                if (m.HasProperty(p)) { var t = m.GetTexture(p); if (t != null) return t; }
            return null;
        }
        public static Color BaseColor(Material m)
        {
            if (m == null) return Color.white;
            foreach (var p in new[] { "_BaseColor", "_Color" }) if (m.HasProperty(p)) return m.GetColor(p);
            return Color.white;
        }
        /// Reads any texture (even non-readable) through the GPU and encodes it as PNG.
        public static byte[] ToPng(Texture tex, Rect? area, int maxSize)
        {
            if (tex == null) return null;
            var r = area ?? new Rect(0, 0, tex.width, tex.height);
            int w = Mathf.Max(1, (int)r.width), h = Mathf.Max(1, (int)r.height);
            var rt = RenderTexture.GetTemporary(tex.width, tex.height, 0, RenderTextureFormat.ARGB32, RenderTextureReadWrite.sRGB);
            var prev = RenderTexture.active;
            Graphics.Blit(tex, rt);
            RenderTexture.active = rt;
            var full = new Texture2D(w, h, TextureFormat.RGBA32, false);
            full.ReadPixels(new Rect(r.x, r.y, w, h), 0, 0);
            full.Apply();
            RenderTexture.active = prev;
            RenderTexture.ReleaseTemporary(rt);
            float scale = Mathf.Min(1f, (float)maxSize / Mathf.Max(w, h));
            if (scale < 1f)
            {
                int ow = Mathf.Max(1, (int)(w * scale)), oh = Mathf.Max(1, (int)(h * scale));
                var rt2 = RenderTexture.GetTemporary(ow, oh, 0, RenderTextureFormat.ARGB32, RenderTextureReadWrite.sRGB);
                Graphics.Blit(full, rt2);
                RenderTexture.active = rt2;
                var small = new Texture2D(ow, oh, TextureFormat.RGBA32, false);
                small.ReadPixels(new Rect(0, 0, ow, oh), 0, 0);
                small.Apply();
                RenderTexture.active = prev;
                RenderTexture.ReleaseTemporary(rt2);
                UnityEngine.Object.Destroy(full);
                full = small;
            }
            var png = ImageConversion.EncodeToPNG(full);
            UnityEngine.Object.Destroy(full);
            return png;
        }
    }

    // ------------------------------------------------------------------ GLB export

    internal static class Glb
    {
        private class Prim { public List<Vector3> pos = new List<Vector3>(); public List<Vector3> nrm = new List<Vector3>(); public List<Vector2> uv = new List<Vector2>(); public List<int> idx = new List<int>(); public int material; }

        /// Exports the visible meshes of a prefab (in its own space) to a binary glTF. Returns null when nothing could be read.
        public static byte[] Export(GameObject prefab, int maxVerts, int texSize)
        {
            // Instantiate under an inactive parent so no game logic (Awake/Start/network) runs.
            var holder = new GameObject("QuotaScanHolder");
            holder.SetActive(false);
            GameObject copy = null;
            try
            {
                copy = UnityEngine.Object.Instantiate(prefab, holder.transform);
                var exclude = new HashSet<Renderer>();
                foreach (var lod in copy.GetComponentsInChildren<LODGroup>(true))
                {
                    var lods = lod.GetLODs();
                    for (int i = 1; i < lods.Length; i++) foreach (var r in lods[i].renderers) if (r != null) exclude.Add(r);
                }
                var list = copy.GetComponentsInChildren<Renderer>(true).Where(r => !exclude.Contains(r) && r.enabled && ActiveUnder(r.transform, copy.transform) && !IsHelper(r)).ToList();
                return ExportRenderers(list, copy.transform, maxVerts, texSize);
            }
            finally
            {
                if (copy != null) UnityEngine.Object.Destroy(copy);
                UnityEngine.Object.Destroy(holder);
            }
        }

        /// Exports the given renderers, positioned relative to root, to a binary glTF.
        public static byte[] ExportRenderers(IEnumerable<Renderer> renderers, Transform root, int maxVerts, int texSize)
        {
            var prims = new List<Prim>();
            var materials = new List<Material>();
            int total = 0;
            foreach (var r in renderers)
            {
                MeshData mesh = null; Matrix4x4 m;
                if (r is SkinnedMeshRenderer smr)
                {
                    if (smr.sharedMesh == null) continue;
                    if (smr.sharedMesh.isReadable)
                    {
                        var baked = new Mesh();
                        smr.BakeMesh(baked, true);
                        mesh = Read(baked);
                        UnityEngine.Object.Destroy(baked);
                        m = root.worldToLocalMatrix * Matrix4x4.TRS(smr.transform.position, smr.transform.rotation, Vector3.one);
                    }
                    else
                    {
                        // Locked mesh: read its bind pose straight from the graphics card.
                        mesh = Read(smr.sharedMesh);
                        m = root.worldToLocalMatrix * smr.transform.localToWorldMatrix;
                    }
                }
                else if (r is MeshRenderer)
                {
                    var mf = r.GetComponent<MeshFilter>();
                    if (mf == null || mf.sharedMesh == null) continue;
                    mesh = Read(mf.sharedMesh);
                    m = root.worldToLocalMatrix * r.transform.localToWorldMatrix;
                }
                else continue;
                if (mesh == null || mesh.v.Length == 0) continue;
                total += mesh.v.Length;
                if (total > maxVerts) return null;
                var mats = r.sharedMaterials;
                for (int s = 0; s < mesh.subs.Count; s++)
                {
                    var tris = mesh.subs[s];
                    if (tris.Length == 0) continue;
                    var mat = mats.Length == 0 ? null : mats[Mathf.Min(s, mats.Length - 1)];
                    int mi = materials.IndexOf(mat); if (mi < 0) { materials.Add(mat); mi = materials.Count - 1; }
                    var p = new Prim { material = mi };
                    var remap = new Dictionary<int, int>();
                    for (int t = 0; t + 2 < tris.Length; t += 3)
                    {
                        // Unity is left-handed, glTF right-handed: mirror X and flip winding.
                        foreach (int src in new[] { tris[t], tris[t + 2], tris[t + 1] })
                        {
                            if (src < 0 || src >= mesh.v.Length) continue;
                            if (!remap.TryGetValue(src, out int dst))
                            {
                                dst = p.pos.Count; remap[src] = dst;
                                var wp = m.MultiplyPoint3x4(mesh.v[src]); p.pos.Add(new Vector3(-wp.x, wp.y, wp.z));
                                var wn = mesh.n.Length > src ? m.MultiplyVector(mesh.n[src]).normalized : Vector3.up; p.nrm.Add(new Vector3(-wn.x, wn.y, wn.z));
                                var tc = mesh.uv.Length > src ? mesh.uv[src] : Vector2.zero; p.uv.Add(new Vector2(tc.x, 1f - tc.y));
                            }
                            p.idx.Add(dst);
                        }
                    }
                    if (p.idx.Count >= 3) prims.Add(p);
                }
            }
            if (prims.Count == 0) return null;
            return Write(prims, materials, texSize);
        }

        /// Trigger boxes, radar dots, scan markers and shadow-only proxies: part of the prefab, not of what you see.
        private static bool IsHelper(Renderer r)
        {
            try { if (r.shadowCastingMode == ShadowCastingMode.ShadowsOnly) return true; } catch { }
            string layer = (LayerMask.LayerToName(r.gameObject.layer) ?? "").ToLowerInvariant();
            if (layer == "mapradar" || layer == "scannode" || layer == "triggers") return true;
            string go = (r.gameObject.name ?? "").ToLowerInvariant();
            if (go.Contains("mapdot") || go.Contains("radardot") || go.Contains("scannode") || go.StartsWith("trigger")) return true;
            foreach (var mat in r.sharedMaterials)
            {
                if (mat == null) continue;
                string n = mat.name.ToLowerInvariant();
                if (n.StartsWith("testtrigger") || n.StartsWith("mapdot") || n.Contains("radar") || n.Contains("scannode")) return true;
            }
            return false;
        }

        private class MeshData { public Vector3[] v; public Vector3[] n = new Vector3[0]; public Vector2[] uv = new Vector2[0]; public List<int[]> subs = new List<int[]>(); }

        private static MeshData Read(Mesh mesh)
        {
            if (mesh.isReadable)
            {
                var d = new MeshData { v = mesh.vertices, n = mesh.normals, uv = mesh.uv };
                for (int s = 0; s < mesh.subMeshCount; s++) d.subs.Add(mesh.GetSubMesh(s).topology == MeshTopology.Triangles ? mesh.GetTriangles(s) : new int[0]);
                return d;
            }
            try { return ReadGpu(mesh); }
            catch (Exception e) { Plugin.Log.LogDebug($"Couldn't read mesh {mesh.name}: {e.Message}"); return null; }
        }

        /// Reads a mesh that isn't CPU-readable by copying its vertex and index buffers back from the GPU.
        private static MeshData ReadGpu(Mesh mesh)
        {
            int vc = mesh.vertexCount;
            if (vc == 0) return null;
            // Read the buffers as they are. Changing vertexBufferTarget/indexBufferTarget makes Unity rebuild
            // them, which fails for locked meshes and can leave the game's own mesh without an index buffer.
            var d = new MeshData { v = new Vector3[vc] };
            var streams = new Dictionary<int, byte[]>();
            bool havePos = false;
            foreach (var a in mesh.GetVertexAttributes())
            {
                bool pos = a.attribute == VertexAttribute.Position, nrm = a.attribute == VertexAttribute.Normal, uv = a.attribute == VertexAttribute.TexCoord0;
                if (!pos && !nrm && !uv) continue;
                if (!streams.TryGetValue(a.stream, out var data))
                {
                    using (var gb = mesh.GetVertexBuffer(a.stream))
                    {
                        if (gb == null) return null;
                        data = new byte[gb.count * gb.stride];
                        gb.GetData(data);
                    }
                    streams[a.stream] = data;
                }
                int stride = mesh.GetVertexBufferStride(a.stream), off = mesh.GetVertexAttributeOffset(a.attribute);
                if (nrm) d.n = new Vector3[vc];
                if (uv) d.uv = new Vector2[vc];
                for (int i = 0; i < vc; i++)
                {
                    int b = i * stride + off;
                    if (b + 4 > data.Length) break;
                    float x = Comp(data, b, a.format, 0), y = a.dimension > 1 ? Comp(data, b, a.format, 1) : 0, z = a.dimension > 2 ? Comp(data, b, a.format, 2) : 0;
                    if (pos) d.v[i] = new Vector3(x, y, z); else if (nrm) d.n[i] = new Vector3(x, y, z); else d.uv[i] = new Vector2(x, y);
                }
                if (pos) havePos = true;
            }
            if (!havePos) return null;
            byte[] ib; bool wide = mesh.indexFormat == IndexFormat.UInt32;
            using (var gb = mesh.GetIndexBuffer())
            {
                if (gb == null) return null;
                ib = new byte[gb.count * gb.stride];
                gb.GetData(ib);
            }
            bool any = false;
            for (int s = 0; s < mesh.subMeshCount; s++)
            {
                var sd = mesh.GetSubMesh(s);
                if (sd.topology != MeshTopology.Triangles) { d.subs.Add(new int[0]); continue; }
                var tris = new int[sd.indexCount];
                for (int j = 0; j < sd.indexCount; j++)
                {
                    int at = sd.indexStart + j;
                    int idx = wide ? (at * 4 + 4 <= ib.Length ? BitConverter.ToInt32(ib, at * 4) : 0) : (at * 2 + 2 <= ib.Length ? BitConverter.ToUInt16(ib, at * 2) : 0);
                    tris[j] = idx + sd.baseVertex;
                }
                d.subs.Add(tris); any |= tris.Length > 0;
            }
            // A buffer the driver wouldn't hand back reads as all zeros: treat that as unreadable.
            if (!any || d.v.All(p => p.x == 0 && p.y == 0 && p.z == 0)) return null;
            return d;
        }

        private static float Comp(byte[] d, int b, VertexAttributeFormat f, int k)
        {
            switch (f)
            {
                case VertexAttributeFormat.Float32: return BitConverter.ToSingle(d, b + 4 * k);
                case VertexAttributeFormat.Float16: return Mathf.HalfToFloat(BitConverter.ToUInt16(d, b + 2 * k));
                case VertexAttributeFormat.UNorm8: return d[b + k] / 255f;
                case VertexAttributeFormat.SNorm8: return Mathf.Max((sbyte)d[b + k] / 127f, -1f);
                case VertexAttributeFormat.UNorm16: return BitConverter.ToUInt16(d, b + 2 * k) / 65535f;
                case VertexAttributeFormat.SNorm16: return Mathf.Max(BitConverter.ToInt16(d, b + 2 * k) / 32767f, -1f);
                default: return 0f;
            }
        }

        private static bool ActiveUnder(Transform t, Transform root)
        {
            for (var c = t; c != null && c != root.parent; c = c.parent) if (!c.gameObject.activeSelf) return false;
            return true;
        }

        private static byte[] Write(List<Prim> prims, List<Material> materials, int texSize)
        {
            var bin = new MemoryStream();
            var views = new List<object>(); var accessors = new List<object>();
            int View(byte[] data, int? target)
            {
                while (bin.Length % 4 != 0) bin.WriteByte(0);
                long off = bin.Length; bin.Write(data, 0, data.Length);
                var v = J.O("buffer", 0, "byteOffset", off, "byteLength", data.Length);
                if (target.HasValue) v["target"] = target.Value;
                views.Add(v); return views.Count - 1;
            }
            int Floats(List<Vector3> list, bool minmax)
            {
                var b = new byte[list.Count * 12]; var mn = Vector3.one * float.MaxValue; var mx = Vector3.one * float.MinValue;
                for (int i = 0; i < list.Count; i++) { var x = list[i]; Buffer.BlockCopy(new[] { x.x, x.y, x.z }, 0, b, i * 12, 12); mn = Vector3.Min(mn, x); mx = Vector3.Max(mx, x); }
                var a = J.O("bufferView", View(b, 34962), "componentType", 5126, "count", list.Count, "type", "VEC3");
                if (minmax) { a["min"] = new List<object> { mn.x, mn.y, mn.z }; a["max"] = new List<object> { mx.x, mx.y, mx.z }; }
                accessors.Add(a); return accessors.Count - 1;
            }
            int Uvs(List<Vector2> list)
            {
                var b = new byte[list.Count * 8];
                for (int i = 0; i < list.Count; i++) Buffer.BlockCopy(new[] { list[i].x, list[i].y }, 0, b, i * 8, 8);
                accessors.Add(J.O("bufferView", View(b, 34962), "componentType", 5126, "count", list.Count, "type", "VEC2")); return accessors.Count - 1;
            }
            int Indices(List<int> list)
            {
                var b = new byte[list.Count * 4]; Buffer.BlockCopy(list.Select(i => (uint)i).ToArray(), 0, b, 0, b.Length);
                accessors.Add(J.O("bufferView", View(b, 34963), "componentType", 5125, "count", list.Count, "type", "SCALAR")); return accessors.Count - 1;
            }
            var images = new List<object>(); var textures = new List<object>(); var mats = new List<object>();
            var texIndex = new Dictionary<Texture, int>();
            foreach (var mat in materials)
            {
                var c = Img.BaseColor(mat);
                var pbr = J.O("baseColorFactor", new List<object> { c.r, c.g, c.b, 1.0 }, "metallicFactor", 0.0, "roughnessFactor", 0.8);
                var tex = Img.BaseTexture(mat);
                if (tex != null)
                {
                    if (!texIndex.TryGetValue(tex, out int ti))
                    {
                        ti = -1;
                        try
                        {
                            var png = Img.ToPng(tex, null, texSize);
                            if (png != null) { images.Add(J.O("bufferView", View(png, null), "mimeType", "image/png")); textures.Add(J.O("source", images.Count - 1)); ti = textures.Count - 1; }
                        }
                        catch { }
                        texIndex[tex] = ti;
                    }
                    if (ti >= 0) pbr["baseColorTexture"] = J.O("index", ti);
                }
                mats.Add(J.O("name", mat != null ? mat.name : "default", "pbrMetallicRoughness", pbr, "doubleSided", true));
            }
            var primitives = new List<object>();
            foreach (var p in prims)
                primitives.Add(J.O("attributes", J.O("POSITION", Floats(p.pos, true), "NORMAL", Floats(p.nrm, false), "TEXCOORD_0", Uvs(p.uv)), "indices", Indices(p.idx), "material", p.material));
            while (bin.Length % 4 != 0) bin.WriteByte(0);
            var gltf = J.O("asset", J.O("version", "2.0", "generator", "Quota Content Scanner " + Plugin.Version),
                "scene", 0, "scenes", new List<object> { J.O("nodes", new List<object> { 0 }) },
                "nodes", new List<object> { J.O("mesh", 0) }, "meshes", new List<object> { J.O("primitives", primitives) },
                "materials", mats, "accessors", accessors, "bufferViews", views, "buffers", new List<object> { J.O("byteLength", bin.Length) });
            if (images.Count > 0) { gltf["images"] = images; gltf["textures"] = textures; }
            var json = Encoding.UTF8.GetBytes(J.Write(gltf));
            int jsonLen = (json.Length + 3) & ~3, binLen = (int)bin.Length;
            var outStream = new MemoryStream();
            var w = new BinaryWriter(outStream);
            w.Write(0x46546C67u); w.Write(2u); w.Write((uint)(12 + 8 + jsonLen + 8 + binLen));
            w.Write((uint)jsonLen); w.Write(0x4E4F534Au); w.Write(json); for (int i = json.Length; i < jsonLen; i++) w.Write((byte)0x20);
            w.Write((uint)binLen); w.Write(0x004E4942u); w.Write(bin.ToArray());
            return outStream.ToArray();
        }
    }

    // ------------------------------------------------------------------ helpers

    internal static class R
    {
        private const BindingFlags F = BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance | BindingFlags.Static | BindingFlags.DeclaredOnly;
        private static readonly Dictionary<string, Type> types = new Dictionary<string, Type>();
        public static Type FindType(string name)
        {
            if (types.TryGetValue(name, out var t)) return t;
            foreach (var a in AppDomain.CurrentDomain.GetAssemblies()) { try { t = a.GetType(name, false); } catch { t = null; } if (t != null) break; }
            return types[name] = t;
        }
        public static object Get(object o, string name)
        {
            if (o == null) return null;
            var type = o as Type ?? o.GetType();
            var target = o is Type ? null : o;
            for (var tt = type; tt != null; tt = tt.BaseType)
            {
                var f = tt.GetField(name, F); if (f != null) try { return f.GetValue(target); } catch { return null; }
                var p = tt.GetProperty(name, F); if (p != null && p.GetIndexParameters().Length == 0) try { return p.GetValue(target); } catch { return null; }
            }
            return null;
        }
        public static IEnumerable<object> List(object o, string name)
        {
            if (Get(o, name) is IEnumerable e && !(e is string)) foreach (var x in e) if (x != null) yield return x;
        }
        public static string Str(object o, string name) => Get(o, name)?.ToString();
        public static int Int(object o, string name, int def) { var v = Get(o, name); try { return v == null ? def : Convert.ToInt32(v, CultureInfo.InvariantCulture); } catch { return def; } }
        public static float Float(object o, string name, float def) { var v = Get(o, name); try { return v == null ? def : Convert.ToSingle(v, CultureInfo.InvariantCulture); } catch { return def; } }
        public static bool Bool(object o, string name, bool def) => Get(o, name) is bool b ? b : def;
    }

    internal sealed class RefEq : IEqualityComparer<object>
    {
        public static readonly RefEq Instance = new RefEq();
        public new bool Equals(object a, object b) => ReferenceEquals(a, b);
        public int GetHashCode(object o) => RuntimeHelpers.GetHashCode(o);
    }

    /// Tiny JSON writer (the game doesn't guarantee a JSON library).
    internal static class J
    {
        public static Dictionary<string, object> O(params object[] kv)
        {
            var d = new Dictionary<string, object>();
            for (int i = 0; i + 1 < kv.Length; i += 2) d[(string)kv[i]] = kv[i + 1];
            return d;
        }
        public static string Write(object v) { var sb = new StringBuilder(); W(sb, v); return sb.ToString(); }
        private static void W(StringBuilder sb, object v)
        {
            switch (v)
            {
                case null: sb.Append("null"); break;
                case string s: Str(sb, s); break;
                case bool b: sb.Append(b ? "true" : "false"); break;
                case float f: sb.Append(float.IsNaN(f) || float.IsInfinity(f) ? "0" : f.ToString("R", CultureInfo.InvariantCulture)); break;
                case double d: sb.Append(double.IsNaN(d) || double.IsInfinity(d) ? "0" : d.ToString("R", CultureInfo.InvariantCulture)); break;
                case int _: case long _: case uint _: sb.Append(Convert.ToString(v, CultureInfo.InvariantCulture)); break;
                case IDictionary<string, object> d:
                    sb.Append('{'); bool first = true;
                    foreach (var kv in d) { if (!first) sb.Append(','); first = false; Str(sb, kv.Key); sb.Append(':'); W(sb, kv.Value); }
                    sb.Append('}'); break;
                case IEnumerable e:
                    sb.Append('['); bool f1 = true;
                    foreach (var x in e) { if (!f1) sb.Append(','); f1 = false; W(sb, x); }
                    sb.Append(']'); break;
                default: Str(sb, v.ToString()); break;
            }
        }
        private static void Str(StringBuilder sb, string s)
        {
            sb.Append('"');
            foreach (char c in s)
            {
                switch (c)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\t': sb.Append("\\t"); break;
                    default: if (c < 0x20) sb.Append("\\u").Append(((int)c).ToString("x4")); else sb.Append(c); break;
                }
            }
            sb.Append('"');
        }
    }
}
