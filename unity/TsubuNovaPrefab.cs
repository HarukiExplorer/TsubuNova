#if UNITY_EDITOR
using UnityEditor;
using UnityEngine;

namespace TsubuNova.UnityTemplate
{
    internal static class TsubuNovaPrefab
    {
        [MenuItem("Tools/TsubuNova/Create Skill Pool Prefab",true)]
        private static bool CanCreate() { return !EditorApplication.isPlayingOrWillChangePlaymode; }

        [MenuItem("Tools/TsubuNova/Create Skill Pool Prefab")]
        private static void Create()
        {
            // Let this editor version serialize its own native prefab.
            // Never overwrite an artist's prefab or edit the active scene.
            var stage = UnityEditor.SceneManagement.EditorSceneManager.NewPreviewScene();
            GameObject root = null;
            try {
                root = new GameObject("TsubuNova Skill Pool");
                UnityEngine.SceneManagement.SceneManager.MoveGameObjectToScene(root,stage);
                var pool = root.AddComponent<TsubuNovaSkillPool>();
                pool.playExampleOnStart = true;
                string path = AssetDatabase.GenerateUniqueAssetPath("Assets/TsubuNova Skill Pool.prefab");
                var asset = PrefabUtility.SaveAsPrefabAsset(root,path);
                if (asset) { Selection.activeObject = asset; EditorGUIUtility.PingObject(asset); }
            }
            finally {
                if (root) Object.DestroyImmediate(root);
                UnityEditor.SceneManagement.EditorSceneManager.ClosePreviewScene(stage);
            }
        }
    }
}
#endif
