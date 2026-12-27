// Définitions de types C# / Udon# des APIs UdonSharp, Unity et VRChat,
// pour écrire des scripts Udon# directs (.cs) avec la même aide que
// les scripts TypeScript : complétion, survol, signatures, F12
// « Atteindre la définition » et contrôle conservateur des noms.
//
// FICHIER GÉNÉRÉ par scripts/generate-udon-types.mjs depuis
// vscode/udon.d.ts, la source unique du catalogue (mêmes types,
// mêmes membres, mêmes docs). Ne pas éditer à la main : modifier
// udon.d.ts (ou les tables d’écarts C# du générateur), puis relancer
//   node scripts/generate-udon-types.mjs
//
// Lecture seule dans le clone VS Code (types/UdonSharp.cs) et servi
// sur /vscode/UdonSharp.cs. Ce n’est PAS un script du projet :
// jamais synchronisé comme script utilisateur, jamais exporté dans
// le zip VRChat, et à ne surtout pas ajouter à un projet Unity (il
// redéclare les types réels du SDK Worlds). Il décrit l’API pour
// l’éditeur ; aucun compilateur C# ne tourne dans le navigateur et
// la compilation Udon finale reste validée dans Unity + SDK Worlds.
//
// Signatures C# réelles quand le dialecte TypeScript a dû adapter :
// paramètres out/ref (Physics.Raycast, VRCJson.Try…, TryGetValue des
// Data Containers, SmoothDamp…), surcharges entières écrasées par
// l’alias number (Random.Range(int, int)…), opérateurs surchargés
// (Vector3 + Vector3, Quaternion * Vector3…), attributs
// [UdonSynced(UdonSyncMode.Smooth)], [FieldChangeCallback("…")],
// [UdonBehaviourSyncMode(BehaviourSyncMode.Manual)], [NetworkCallable].
// Les types aplatis du dialecte (VRCPlayerApiTrackingDataType…) sont
// déclarés à plat ; l’alias imbriqué réel (VRCPlayerApi.TrackingDataType)
// est connu de la complétion et de F12.

namespace UdonSharp
{
    /// Champ synchronisé réseau ([UdonSynced] en Udon#). Écrire @UdonSynced (ou // @UdonSynced)
    /// juste avant le champ ; le convertisseur génère l'attribut C#. Penser Networking.SetOwner +
    /// RequestSerialization (sync Manual) pour pousser une nouvelle valeur.
    public sealed class UdonSyncedAttribute : Attribute
    {
        public UdonSyncedAttribute(UdonSyncMode syncMode = UdonSyncMode.None) { }
    }

    /// [FieldChangeCallback("NomPropriete")] : callback quand le champ synchronisé change.
    public sealed class FieldChangeCallbackAttribute : Attribute
    {
        public FieldChangeCallbackAttribute(string propertyName) { }
    }

    /// [UdonBehaviourSyncMode(BehaviourSyncMode.Manual)] sur la classe.
    public sealed class UdonBehaviourSyncModeAttribute : Attribute
    {
        public UdonBehaviourSyncModeAttribute(BehaviourSyncMode mode) { }
    }

    /// Mode de synchronisation d'un UdonBehaviour.
    public enum BehaviourSyncMode
    {
        None = 0,
        Continuous = 1,
        Manual = 2,
    }

    /// UdonSharp.UdonSharpBehaviour : classe de base de tout script du dialecte (export class
    /// MonScript extends UdonSharpBehaviour). Les événements ci-dessous sont les méthodes à
    /// redéfinir dans le script ; le convertisseur génère public override pour les événements
    /// VRChat reconnus. Start / Update / Awake... sont les messages Unity.
    public abstract class UdonSharpBehaviour : MonoBehaviour
    {
        /// Texte affiché quand le joueur vise l'objet interactif.
        public string InteractionText { get; set; }

        /// Désactive l'interaction (Interact) sur cet objet.
        public bool DisableInteractive { get; set; }
        public void SendCustomEvent(string eventName) { }
        public void SendCustomEventDelayedSeconds(string eventName, float delaySeconds, EventTiming eventTiming = EventTiming.Update) { }
        public void SendCustomEventDelayedFrames(string eventName, int delayFrames, EventTiming eventTiming = EventTiming.Update) { }
        public void SendCustomNetworkEvent(NetworkEventTarget target, string eventName) { }
        public void RequestSerialization() { }
        public object GetProgramVariable(string name) => default;
        public void SetProgramVariable(string name, object value) { }
        public virtual void PostLateUpdate() { }
        public virtual void Interact() { }
        public virtual void OnPickup() { }
        public virtual void OnDrop() { }
        public virtual void OnPickupUseDown() { }
        public virtual void OnPickupUseUp() { }
        public virtual void OnPlayerJoined(VRCPlayerApi player) { }
        public virtual void OnPlayerLeft(VRCPlayerApi player) { }
        public virtual void OnPlayerRespawn(VRCPlayerApi player) { }
        public virtual void OnPlayerTriggerEnter(VRCPlayerApi player) { }
        public virtual void OnPlayerTriggerStay(VRCPlayerApi player) { }
        public virtual void OnPlayerTriggerExit(VRCPlayerApi player) { }
        public virtual void OnPlayerCollisionEnter(VRCPlayerApi player) { }
        public virtual void OnPlayerCollisionStay(VRCPlayerApi player) { }
        public virtual void OnPlayerCollisionExit(VRCPlayerApi player) { }
        public virtual void OnAvatarChanged(VRCPlayerApi player) { }
        public virtual void OnAvatarEyeHeightChanged(VRCPlayerApi player, float prevEyeHeightAsMeters) { }
        public virtual void OnLanguageChanged(string language) { }
        public virtual void OnPreSerialization() { }
        public virtual void OnPostSerialization(SerializationResult result) { }
        public virtual void OnDeserialization() { }
        public virtual void OnOwnershipTransferred(VRCPlayerApi newOwner) { }
        public virtual bool OnOwnershipRequest(VRCPlayerApi requestingPlayer, VRCPlayerApi newOwner) => default;
        public virtual void OnMasterTransferred(VRCPlayerApi newMaster) { }
        public virtual void OnStationEntered(VRCPlayerApi player) { }
        public virtual void OnStationExited(VRCPlayerApi player) { }
        public virtual void OnVideoReady() { }
        public virtual void OnVideoStart() { }
        public virtual void OnVideoPlay() { }
        public virtual void OnVideoPause() { }
        public virtual void OnVideoEnd() { }
        public virtual void OnVideoLoop() { }
        public virtual void OnVideoError(VideoError videoError) { }
        public virtual void OnImageLoadSuccess(IVRCImageDownload result) { }
        public virtual void OnImageLoadError(IVRCImageDownload result) { }
        public virtual void OnStringLoadSuccess(IVRCStringDownload result) { }
        public virtual void OnStringLoadError(IVRCStringDownload result) { }
        public virtual void OnPlayerDataUpdated(VRCPlayerApi player, PlayerDataInfo[] infos) { }
        public virtual void OnPlayerRestored(VRCPlayerApi player) { }
        public virtual void OnContactEnter(ContactEnterInfo contactInfo) { }
        public virtual void OnContactExit(ContactExitInfo contactInfo) { }
        public virtual void InputJump(bool value, UdonInputEventArgs args) { }
        public virtual void InputUse(bool value, UdonInputEventArgs args) { }
        public virtual void InputGrab(bool value, UdonInputEventArgs args) { }
        public virtual void InputDrop(bool value, UdonInputEventArgs args) { }
        public virtual void InputMoveHorizontal(float value, UdonInputEventArgs args) { }
        public virtual void InputMoveVertical(float value, UdonInputEventArgs args) { }
        public virtual void InputLookHorizontal(float value, UdonInputEventArgs args) { }
        public virtual void InputLookVertical(float value, UdonInputEventArgs args) { }

        /// C# : variante avec arguments, pour les méthodes [NetworkCallable] (SDK récent).
        public void SendCustomNetworkEvent(NetworkEventTarget target, string eventName, params object[] parameters) { }
    }

    /// UdonSharp.UdonSyncMode : interpolation d’un champ [UdonSynced] (None, Linear, Smooth).
    public enum UdonSyncMode
    {
        None = 0,
        Linear = 1,
        Smooth = 2,
    }
}

namespace UnityEngine
{
    /// [SerializeField] : champ privé visible dans l'Inspector Unity.
    public sealed class SerializeFieldAttribute : Attribute
    {
        public SerializeFieldAttribute() { }
    }

    /// [Header("Titre")] : titre de section dans l'Inspector Unity.
    public sealed class HeaderAttribute : Attribute
    {
        public HeaderAttribute(string header) { }
    }

    /// [Tooltip("...")] : aide au survol dans l'Inspector Unity.
    public sealed class TooltipAttribute : Attribute
    {
        public TooltipAttribute(string tooltip) { }
    }

    /// [Range(min, max)] : curseur dans l'Inspector Unity.
    public sealed class RangeAttribute : Attribute
    {
        public RangeAttribute(float min, float max) { }
    }

    /// [HideInInspector] : champ public masqué dans l'Inspector Unity.
    public sealed class HideInInspectorAttribute : Attribute
    {
        public HideInInspectorAttribute() { }
    }

    /// [RequireComponent(typeof(...))] : composant requis sur le même objet.
    public sealed class RequireComponentAttribute : Attribute
    {
        public RequireComponentAttribute(params Type[] requiredComponents) { }
    }

    /// [AddComponentMenu("...")] : entrée du menu Add Component.
    public sealed class AddComponentMenuAttribute : Attribute
    {
        public AddComponentMenuAttribute(string menuName) { }
    }

    /// UnityEngine.Object. Nommé UnityObject ici car Object est déjà le type JavaScript/TypeScript
    /// ; le dialecte utilise object (minuscule) ou le type concret du champ.
    public abstract class Object
    {
        public string name { get; set; }
        public static T Instantiate<T>(T original) where T : Object => default;
        public static T Instantiate<T>(T original, Vector3 position, Quaternion rotation) where T : Object => default;
        public static T Instantiate<T>(T original, Transform parent) where T : Object => default;
        public static T Instantiate<T>(T original, Vector3 position, Quaternion rotation, Transform parent) where T : Object => default;
        public static void Destroy(Object obj, float delay = 0f) { }
        public static void DontDestroyOnLoad(Object target) { }
        public static T FindObjectOfType<T>() where T : Object => default;
        public static T[] FindObjectsOfType<T>() where T : Object => default;
        public string ToString() => default;
    }

    /// UnityEngine.Component : base de tout composant attaché à un GameObject.
    public abstract class Component : Object
    {
        public GameObject gameObject { get; }
        public Transform transform { get; }
        public string tag { get; set; }
        public bool CompareTag(string tag) => default;
        public T GetComponent<T>() where T : Component => default;
        public Component GetComponent(string type) => default;
        public T GetComponentInChildren<T>(bool includeInactive = false) where T : Component => default;
        public T[] GetComponentsInChildren<T>(bool includeInactive = false) where T : Component => default;
        public T GetComponentInParent<T>(bool includeInactive = false) where T : Component => default;
        public T[] GetComponentsInParent<T>(bool includeInactive = false) where T : Component => default;
    }

    /// UnityEngine.Behaviour : composant activable/désactivable.
    public abstract class Behaviour : Component
    {
        public bool enabled { get; set; }
        public bool isActiveAndEnabled { get; }
    }

    /// UnityEngine.ScriptableObject (rare en world, base de certains assets).
    public abstract class ScriptableObject : Object
    {
        public static T CreateInstance<T>() where T : ScriptableObject => default;
    }

    /// UnityEngine.Collision : informations d'une collision physique.
    public class Collision
    {
        public Collider collider { get; }
        public Rigidbody rigidbody { get; }
        public Transform transform { get; }
        public GameObject gameObject { get; }
        public Vector3 relativeVelocity { get; }
        public Vector3 impulse { get; }
        public int contactCount { get; }
        public ContactPoint GetContact(int index) => default;
    }

    /// UnityEngine.ContactPoint : un point de contact d'une collision.
    public struct ContactPoint
    {
        public Vector3 point { get; }
        public Vector3 normal { get; }
        public float separation { get; }
        public Collider thisCollider { get; }
        public Collider otherCollider { get; }
    }

    /// UnityEngine.ControllerColliderHit : collision d'un CharacterController.
    public class ControllerColliderHit : Collision
    {
        public Vector3 point { get; }
        public Vector3 normal { get; }
        public Vector3 moveDirection { get; }
        public float moveLength { get; }
    }

    /// UnityEngine.MonoBehaviour : messages Unity (Start, Update...) et base de UdonSharpBehaviour.
    /// Invoke / coroutines n'existent pas en Udon : utiliser SendCustomEventDelayedSeconds /
    /// DelayedFrames.
    public abstract class MonoBehaviour : Behaviour
    {
        protected virtual void Awake() { }
        protected virtual void Start() { }
        protected virtual void OnEnable() { }
        protected virtual void OnDisable() { }
        protected virtual void Update() { }
        protected virtual void FixedUpdate() { }
        protected virtual void LateUpdate() { }
        protected virtual void OnDestroy() { }
        protected virtual void OnTriggerEnter(Collider other) { }
        protected virtual void OnTriggerStay(Collider other) { }
        protected virtual void OnTriggerExit(Collider other) { }
        protected virtual void OnCollisionEnter(Collision collision) { }
        protected virtual void OnCollisionStay(Collision collision) { }
        protected virtual void OnCollisionExit(Collision collision) { }
        protected virtual void OnControllerColliderHit(ControllerColliderHit hit) { }
        protected virtual void OnParticleCollision(GameObject other) { }
        protected virtual void OnMouseDown() { }
        protected virtual void OnMouseUp() { }
        protected virtual void OnMouseEnter() { }
        protected virtual void OnMouseExit() { }
        protected virtual void OnMouseDrag() { }
        protected virtual void OnBecameVisible() { }
        protected virtual void OnBecameInvisible() { }
        protected virtual void OnApplicationFocus(bool hasFocus) { }
        protected virtual void OnApplicationPause(bool pauseStatus) { }

        /// UnityEngine.MonoBehaviour.print : alias de Debug.Log, message Unity courant.
        public static void print(object message) { }
    }

    /// UnityEngine.PrimitiveType : formes de GameObject.CreatePrimitive.
    public enum PrimitiveType
    {
        Sphere = 0,
        Capsule = 1,
        Cylinder = 2,
        Cube = 3,
        Plane = 4,
        Quad = 5,
    }

    /// UnityEngine.GameObject : un objet de la scène et ses composants.
    public class GameObject : Object
    {
        public GameObject(string name = null) { }
        public Transform transform { get; }
        public bool activeSelf { get; }
        public bool activeInHierarchy { get; }
        public bool isStatic { get; set; }
        public int layer { get; set; }
        public string tag { get; set; }
        public void SetActive(bool value) { }
        public bool CompareTag(string tag) => default;
        public T GetComponent<T>() where T : Component => default;
        public Component GetComponent(string type) => default;
        public T GetComponentInChildren<T>(bool includeInactive = false) where T : Component => default;
        public T[] GetComponentsInChildren<T>(bool includeInactive = false) where T : Component => default;
        public T GetComponentInParent<T>(bool includeInactive = false) where T : Component => default;
        public T[] GetComponentsInParent<T>(bool includeInactive = false) where T : Component => default;
        public T AddComponent<T>() where T : Component => default;
        public static GameObject Find(string name) => default;
        public static GameObject FindWithTag(string tag) => default;
        public static GameObject[] FindGameObjectsWithTag(string tag) => default;
        public static GameObject CreatePrimitive(PrimitiveType type) => default;
    }

    /// UnityEngine.Transform : position, rotation, échelle et hiérarchie.
    public class Transform : Component
    {
        public Vector3 position { get; set; }
        public Vector3 localPosition { get; set; }
        public Quaternion rotation { get; set; }
        public Quaternion localRotation { get; set; }
        public Vector3 eulerAngles { get; set; }
        public Vector3 localEulerAngles { get; set; }
        public Vector3 localScale { get; set; }
        public Vector3 lossyScale { get; }
        public Vector3 forward { get; }
        public Vector3 right { get; }
        public Vector3 up { get; }
        public Transform parent { get; set; }
        public Transform root { get; }
        public int childCount { get; }
        public int hierarchyCount { get; }
        public void Translate(Vector3 translation, Space relativeTo = Space.Self) { }
        public void Translate(float x, float y, float z, Space relativeTo = Space.Self) { }
        public void Rotate(Vector3 eulers, Space relativeTo = Space.Self) { }
        public void Rotate(float xAngle, float yAngle, float zAngle, Space relativeTo = Space.Self) { }
        public void RotateAround(Vector3 point, Vector3 axis, float angle) { }
        public void LookAt(Transform target, Vector3 worldUp = default) { }
        public void LookAt(Vector3 worldPosition, Vector3 worldUp = default) { }
        public void SetParent(Transform parent, bool worldPositionStays = true) { }
        public void SetPositionAndRotation(Vector3 position, Quaternion rotation) { }
        public Transform GetChild(int index) => default;
        public Transform Find(string name) => default;
        public bool IsChildOf(Transform parent) => default;
        public void DetachChildren() { }
        public Vector3 TransformPoint(Vector3 position) => default;
        public Vector3 InverseTransformPoint(Vector3 position) => default;
        public Vector3 TransformDirection(Vector3 direction) => default;
        public Vector3 InverseTransformDirection(Vector3 direction) => default;
    }

    /// UnityEngine.Space : repère local ou monde (Transform.Translate/Rotate).
    public enum Space
    {
        World = 0,
        Self = 1,
    }

    /// UnityEngine.RectTransform : Transform des éléments UI Canvas.
    public class RectTransform : Transform
    {
        public Vector2 anchoredPosition { get; set; }
        public Vector3 anchoredPosition3D { get; set; }
        public Vector2 sizeDelta { get; set; }
        public Vector2 anchorMin { get; set; }
        public Vector2 anchorMax { get; set; }
        public Vector2 pivot { get; set; }
        public Rect rect { get; }
        public Vector2 offsetMin { get; set; }
        public Vector2 offsetMax { get; set; }
        public void SetSizeWithCurrentAnchors(RectTransformAxis axis, float size) { }
    }

    /// Axe de RectTransform.SetSizeWithCurrentAnchors.
    public enum RectTransformAxis
    {
        Horizontal = 0,
        Vertical = 1,
    }

    /// UnityEngine.Vector2 : vecteur / point 2D.
    public struct Vector2
    {
        public Vector2(float x = 0f, float y = 0f) { }
        public float x { get; set; }
        public float y { get; set; }
        public float magnitude { get; }
        public float sqrMagnitude { get; }
        public Vector2 normalized { get; }
        public void Set(float newX, float newY) { }
        public void Scale(Vector2 scale) { }
        public void Normalize() { }
        public string ToString() => default;
        public static Vector2 zero { get; }
        public static Vector2 one { get; }
        public static Vector2 up { get; }
        public static Vector2 down { get; }
        public static Vector2 left { get; }
        public static Vector2 right { get; }
        public static float Distance(Vector2 a, Vector2 b) => default;
        public static float Dot(Vector2 a, Vector2 b) => default;
        public static Vector2 Lerp(Vector2 a, Vector2 b, float t) => default;
        public static Vector2 MoveTowards(Vector2 current, Vector2 target, float maxDistanceDelta) => default;
        public static Vector2 ClampMagnitude(Vector2 vector, float maxLength) => default;
        public static float Angle(Vector2 from, Vector2 to) => default;
        public static float SignedAngle(Vector2 from, Vector2 to) => default;
        public static Vector2 Min(Vector2 a, Vector2 b) => default;
        public static Vector2 Max(Vector2 a, Vector2 b) => default;
        public static Vector2 Scale(Vector2 a, Vector2 b) => default;
        public static Vector2 Reflect(Vector2 inDirection, Vector2 inNormal) => default;
        public static Vector2 Perpendicular(Vector2 inDirection) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Vector2 operator +(Vector2 a, Vector2 b) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Vector2 operator -(Vector2 a, Vector2 b) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Vector2 operator -(Vector2 a) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Vector2 operator *(Vector2 a, float d) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Vector2 operator *(float d, Vector2 a) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Vector2 operator /(Vector2 a, float d) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static bool operator ==(Vector2 lhs, Vector2 rhs) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static bool operator !=(Vector2 lhs, Vector2 rhs) => default;
        public override bool Equals(object obj) => default;
        public override int GetHashCode() => default;
    }

    /// UnityEngine.Vector3 : vecteur / point 3D (positions, directions).
    public struct Vector3
    {
        public Vector3(float x = 0f, float y = 0f, float z = 0f) { }
        public float x { get; set; }
        public float y { get; set; }
        public float z { get; set; }
        public float magnitude { get; }
        public float sqrMagnitude { get; }
        public Vector3 normalized { get; }
        public void Set(float newX, float newY, float newZ) { }
        public void Scale(Vector3 scale) { }
        public void Normalize() { }
        public string ToString() => default;
        public static Vector3 zero { get; }
        public static Vector3 one { get; }
        public static Vector3 up { get; }
        public static Vector3 down { get; }
        public static Vector3 left { get; }
        public static Vector3 right { get; }
        public static Vector3 forward { get; }
        public static Vector3 back { get; }
        public static Vector3 positiveInfinity { get; }
        public static Vector3 negativeInfinity { get; }
        public static float Distance(Vector3 a, Vector3 b) => default;
        public static float Dot(Vector3 a, Vector3 b) => default;
        public static Vector3 Cross(Vector3 a, Vector3 b) => default;
        public static Vector3 Lerp(Vector3 a, Vector3 b, float t) => default;
        public static Vector3 LerpUnclamped(Vector3 a, Vector3 b, float t) => default;
        public static Vector3 Slerp(Vector3 a, Vector3 b, float t) => default;
        public static Vector3 MoveTowards(Vector3 current, Vector3 target, float maxDistanceDelta) => default;
        public static Vector3 RotateTowards(Vector3 current, Vector3 target, float maxRadiansDelta, float maxMagnitudeDelta) => default;
        public static Vector3 ClampMagnitude(Vector3 vector, float maxLength) => default;
        public static float Angle(Vector3 from, Vector3 to) => default;
        public static float SignedAngle(Vector3 from, Vector3 to, Vector3 axis) => default;
        public static Vector3 Project(Vector3 vector, Vector3 onNormal) => default;
        public static Vector3 ProjectOnPlane(Vector3 vector, Vector3 planeNormal) => default;
        public static Vector3 Reflect(Vector3 inDirection, Vector3 inNormal) => default;
        public static Vector3 Min(Vector3 a, Vector3 b) => default;
        public static Vector3 Max(Vector3 a, Vector3 b) => default;
        public static Vector3 Scale(Vector3 a, Vector3 b) => default;

        /// C# : ref currentVelocity ; ici l'objet passé porte la vélocité.
        public static Vector3 SmoothDamp(Vector3 current, Vector3 target, ref Vector3 currentVelocity, float smoothTime, float maxSpeed = float.PositiveInfinity, float deltaTime = -1f) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Vector3 operator +(Vector3 a, Vector3 b) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Vector3 operator -(Vector3 a, Vector3 b) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Vector3 operator -(Vector3 a) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Vector3 operator *(Vector3 a, float d) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Vector3 operator *(float d, Vector3 a) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Vector3 operator /(Vector3 a, float d) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static bool operator ==(Vector3 lhs, Vector3 rhs) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static bool operator !=(Vector3 lhs, Vector3 rhs) => default;
        public override bool Equals(object obj) => default;
        public override int GetHashCode() => default;
    }

    /// UnityEngine.Vector4 : vecteur 4D (souvent paramètres de shader).
    public struct Vector4
    {
        public Vector4(float x = 0f, float y = 0f, float z = 0f, float w = 0f) { }
        public float x { get; set; }
        public float y { get; set; }
        public float z { get; set; }
        public float w { get; set; }
        public float magnitude { get; }
        public float sqrMagnitude { get; }
        public Vector4 normalized { get; }
        public void Set(float newX, float newY, float newZ, float newW) { }
        public void Scale(Vector4 scale) { }
        public void Normalize() { }
        public string ToString() => default;
        public static Vector4 zero { get; }
        public static Vector4 one { get; }
        public static float Distance(Vector4 a, Vector4 b) => default;
        public static float Dot(Vector4 a, Vector4 b) => default;
        public static Vector4 Lerp(Vector4 a, Vector4 b, float t) => default;
        public static Vector4 MoveTowards(Vector4 current, Vector4 target, float maxDistanceDelta) => default;
        public static Vector4 Scale(Vector4 a, Vector4 b) => default;
        public static Vector4 Min(Vector4 a, Vector4 b) => default;
        public static Vector4 Max(Vector4 a, Vector4 b) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Vector4 operator +(Vector4 a, Vector4 b) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Vector4 operator -(Vector4 a, Vector4 b) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Vector4 operator -(Vector4 a) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Vector4 operator *(Vector4 a, float d) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Vector4 operator *(float d, Vector4 a) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Vector4 operator /(Vector4 a, float d) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static bool operator ==(Vector4 lhs, Vector4 rhs) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static bool operator !=(Vector4 lhs, Vector4 rhs) => default;
        public override bool Equals(object obj) => default;
        public override int GetHashCode() => default;
    }

    /// UnityEngine.Quaternion : rotation 3D.
    public struct Quaternion
    {
        public Quaternion(float x = 0f, float y = 0f, float z = 0f, float w = 0f) { }
        public float x { get; set; }
        public float y { get; set; }
        public float z { get; set; }
        public float w { get; set; }
        public Vector3 eulerAngles { get; set; }
        public Quaternion normalized { get; }
        public void Set(float newX, float newY, float newZ, float newW) { }
        public void SetLookRotation(Vector3 view, Vector3 up = default) { }
        public string ToString() => default;
        public static Quaternion identity { get; }
        public static Quaternion Euler(float x, float y, float z) => default;
        public static Quaternion Euler(Vector3 euler) => default;
        public static Quaternion AngleAxis(float angle, Vector3 axis) => default;
        public static Quaternion LookRotation(Vector3 forward, Vector3 upwards = default) => default;
        public static Quaternion Lerp(Quaternion a, Quaternion b, float t) => default;
        public static Quaternion Slerp(Quaternion a, Quaternion b, float t) => default;
        public static Quaternion RotateTowards(Quaternion from, Quaternion to, float maxDegreesDelta) => default;
        public static float Angle(Quaternion a, Quaternion b) => default;
        public static float Dot(Quaternion a, Quaternion b) => default;
        public static Quaternion Inverse(Quaternion rotation) => default;
        public static Quaternion Normalize(Quaternion q) => default;
        public static Quaternion FromToRotation(Vector3 fromDirection, Vector3 toDirection) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Quaternion operator *(Quaternion lhs, Quaternion rhs) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Vector3 operator *(Quaternion rotation, Vector3 point) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static bool operator ==(Quaternion lhs, Quaternion rhs) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static bool operator !=(Quaternion lhs, Quaternion rhs) => default;
        public override bool Equals(object obj) => default;
        public override int GetHashCode() => default;
    }

    /// UnityEngine.Color : couleur RGBA en flottants 0..1.
    public struct Color
    {
        public Color(float r = 0f, float g = 0f, float b = 0f, float a = 0f) { }
        public float r { get; set; }
        public float g { get; set; }
        public float b { get; set; }
        public float a { get; set; }
        public float grayscale { get; }
        public float maxColorComponent { get; }
        public string ToString() => default;
        public static Color red { get; }
        public static Color green { get; }
        public static Color blue { get; }
        public static Color white { get; }
        public static Color black { get; }
        public static Color yellow { get; }
        public static Color cyan { get; }
        public static Color magenta { get; }
        public static Color gray { get; }
        public static Color grey { get; }
        public static Color clear { get; }
        public static Color Lerp(Color a, Color b, float t) => default;
        public static Color LerpUnclamped(Color a, Color b, float t) => default;
        public static Color HSVToRGB(float H, float S, float V, bool hdr = false) => default;

        /// C# : out H, S, V ; ici les valeurs reviennent dans un objet.
        public static void RGBToHSV(Color rgbColor, out float H, out float S, out float V) { }

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Color operator +(Color a, Color b) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Color operator -(Color a, Color b) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Color operator *(Color a, Color b) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Color operator *(Color a, float b) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Color operator *(float b, Color a) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Color operator /(Color a, float b) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static bool operator ==(Color lhs, Color rhs) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static bool operator !=(Color lhs, Color rhs) => default;
        public override bool Equals(object obj) => default;
        public override int GetHashCode() => default;
    }

    /// UnityEngine.Color32 : couleur RGBA en octets 0..255.
    public struct Color32
    {
        public Color32(byte r = 0, byte g = 0, byte b = 0, byte a = 0) { }
        public byte r { get; set; }
        public byte g { get; set; }
        public byte b { get; set; }
        public byte a { get; set; }
        public string ToString() => default;
        public static Color32 Lerp(Color32 a, Color32 b, float t) => default;
    }

    /// UnityEngine.ColorUtility : conversions couleur <-> hexadécimal.
    public static class ColorUtility
    {
        /// C# : out color ; ici l'objet passé reçoit la couleur parsée.
        public static bool TryParseHtmlString(string htmlString, out Color color) => default;
        public static string ToHtmlStringRGB(Color color) => default;
        public static string ToHtmlStringRGBA(Color color) => default;
    }

    /// UnityEngine.Rect : rectangle 2D (UI, zones).
    public struct Rect
    {
        public Rect(float x = 0f, float y = 0f, float width = 0f, float height = 0f) { }
        public float x { get; set; }
        public float y { get; set; }
        public float width { get; set; }
        public float height { get; set; }
        public Vector2 position { get; set; }
        public Vector2 size { get; set; }
        public Vector2 center { get; set; }
        public Vector2 min { get; }
        public Vector2 max { get; }
        public float xMin { get; }
        public float xMax { get; }
        public float yMin { get; }
        public float yMax { get; }
        public bool Contains(Vector2 point) => default;
        public bool Overlaps(Rect other) => default;
        public void Set(float x, float y, float width, float height) { }
        public string ToString() => default;
    }

    /// UnityEngine.Bounds : boîte englobante alignée sur les axes.
    public struct Bounds
    {
        public Bounds(Vector3 center = default, Vector3 size = default) { }
        public Vector3 center { get; set; }
        public Vector3 size { get; set; }
        public Vector3 extents { get; set; }
        public Vector3 min { get; }
        public Vector3 max { get; }
        public bool Contains(Vector3 point) => default;
        public bool Intersects(Bounds bounds) => default;
        public void Encapsulate(Vector3 point) { }
        public void Expand(float amount) { }
        public Vector3 ClosestPoint(Vector3 point) => default;
        public string ToString() => default;
    }

    /// UnityEngine.Ray : rayon origine + direction (Physics.Raycast).
    public struct Ray
    {
        public Ray(Vector3 origin = default, Vector3 direction = default) { }
        public Vector3 origin { get; set; }
        public Vector3 direction { get; set; }
        public Vector3 GetPoint(float distance) => default;
        public string ToString() => default;
    }

    /// UnityEngine.Plane : plan infini normal + distance.
    public struct Plane
    {
        public Plane(Vector3 inNormal = default, Vector3 inPoint = default) { }
        public Vector3 normal { get; set; }
        public float distance { get; set; }
        public float GetDistanceToPoint(Vector3 point) => default;
        public bool GetSide(Vector3 point) => default;
        public Vector3 ClosestPointOnPlane(Vector3 point) => default;

        /// C# : out enter ; ici la distance revient en valeur de retour.
        public bool Raycast(Ray ray, out float enter) => default;
        public void Flip() { }
    }

    /// UnityEngine.Matrix4x4 : matrice de transformation 4x4.
    public struct Matrix4x4
    {
        public float determinant { get; }
        public Matrix4x4 inverse { get; }
        public Matrix4x4 transpose { get; }
        public Vector3 MultiplyPoint(Vector3 point) => default;
        public Vector3 MultiplyPoint3x4(Vector3 point) => default;
        public Vector3 MultiplyVector(Vector3 vector) => default;
        public Vector4 GetColumn(int index) => default;
        public Vector4 GetRow(int index) => default;
        public void SetColumn(int index, Vector4 column) { }
        public void SetRow(int index, Vector4 row) { }
        public string ToString() => default;
        public static Matrix4x4 identity { get; }
        public static Matrix4x4 zero { get; }
        public static Matrix4x4 TRS(Vector3 pos, Quaternion q, Vector3 s) => default;
        public static Matrix4x4 Translate(Vector3 vector) => default;
        public static Matrix4x4 Rotate(Quaternion q) => default;
        public static Matrix4x4 Scale(Vector3 vector) => default;
        public static Matrix4x4 LookAt(Vector3 from, Vector3 to, Vector3 up) => default;
        public static Matrix4x4 Inverse(Matrix4x4 m) => default;
        public static Matrix4x4 Transpose(Matrix4x4 m) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Matrix4x4 operator *(Matrix4x4 lhs, Matrix4x4 rhs) => default;

        /// Opérateur C# surchargé (non typable dans le dialecte TypeScript).
        public static Vector4 operator *(Matrix4x4 lhs, Vector4 vector) => default;
        public override bool Equals(object obj) => default;
        public override int GetHashCode() => default;
    }

    /// UnityEngine.LayerMask : masque de layers pour la physique.
    public struct LayerMask
    {
        public int value { get; set; }
        public static int GetMask(params string[] layerNames) => default;
        public static int NameToLayer(string layerName) => default;
        public static string LayerToName(int layer) => default;
    }

    /// UnityEngine.AnimationCurve : courbe d'animation éditable.
    public class AnimationCurve
    {
        public AnimationCurve(params Keyframe[] keys) { }
        public int length { get; }
        public float Evaluate(float time) => default;
        public int AddKey(float time, float value) => default;
        public void RemoveKey(int index) { }
        public static AnimationCurve Linear(float timeStart, float valueStart, float timeEnd, float valueEnd) => default;
        public static AnimationCurve EaseInOut(float timeStart, float valueStart, float timeEnd, float valueEnd) => default;
        public static AnimationCurve Constant(float timeStart, float timeEnd, float value) => default;
    }

    /// UnityEngine.Keyframe : un point d'une AnimationCurve.
    public struct Keyframe
    {
        public Keyframe(float time = 0f, float value = 0f, float inTangent = 0f, float outTangent = 0f) { }
        public float time { get; set; }
        public float value { get; set; }
        public float inTangent { get; set; }
        public float outTangent { get; set; }
    }

    /// UnityEngine.Debug : journal de la console Unity / VRChat.
    public static class Debug
    {
        public static void Log(object message, Object context = default) { }
        public static void LogWarning(object message, Object context = default) { }
        public static void LogError(object message, Object context = default) { }
        public static void LogException(object exception, Object context = default) { }
        public static void DrawLine(Vector3 start, Vector3 end, Color color = default, float duration = 0f) { }
        public static void DrawRay(Vector3 start, Vector3 dir, Color color = default, float duration = 0f) { }
    }

    /// UnityEngine.Time : horloge du jeu (secondes).
    public static class Time
    {
        public static float time { get; }
        public static float deltaTime { get; }
        public static float fixedDeltaTime { get; }
        public static float unscaledDeltaTime { get; }
        public static float smoothDeltaTime { get; }
        public static float realtimeSinceStartup { get; }
        public static float timeSinceLevelLoad { get; }
        public static int frameCount { get; }
        public static float timeScale { get; set; }
        public static float maximumDeltaTime { get; set; }
        public static float fixedTime { get; set; }
    }

    /// UnityEngine.Mathf : fonctions mathématiques flottantes.
    public static class Mathf
    {
        public static float PI { get; }
        public static float Infinity { get; }
        public static float NegativeInfinity { get; }
        public static float Deg2Rad { get; }
        public static float Rad2Deg { get; }
        public static float Epsilon { get; }
        public static float Abs(float f) => default;
        public static float Sign(float f) => default;
        public static float Min(float a, float b) => default;
        public static float Max(float a, float b) => default;
        public static float Clamp(float value, float min, float max) => default;
        public static float Clamp01(float value) => default;
        public static float Lerp(float a, float b, float t) => default;
        public static float LerpUnclamped(float a, float b, float t) => default;
        public static float LerpAngle(float a, float b, float t) => default;
        public static float InverseLerp(float a, float b, float value) => default;
        public static float SmoothStep(float from, float to, float t) => default;
        public static float MoveTowards(float current, float target, float maxDelta) => default;
        public static float MoveTowardsAngle(float current, float target, float maxDelta) => default;
        public static float PingPong(float t, float length) => default;
        public static float Repeat(float t, float length) => default;
        public static float Round(float f) => default;
        public static float Floor(float f) => default;
        public static float Ceil(float f) => default;
        public static int RoundToInt(float f) => default;
        public static int FloorToInt(float f) => default;
        public static int CeilToInt(float f) => default;
        public static float Sqrt(float f) => default;
        public static float Pow(float f, float p) => default;
        public static float Exp(float power) => default;
        public static float Log(float f, float p = 0f) => default;
        public static float Log10(float f) => default;
        public static float Sin(float f) => default;
        public static float Cos(float f) => default;
        public static float Tan(float f) => default;
        public static float Asin(float f) => default;
        public static float Acos(float f) => default;
        public static float Atan(float f) => default;
        public static float Atan2(float y, float x) => default;
        public static bool Approximately(float a, float b) => default;
        public static float DeltaAngle(float current, float target) => default;

        /// C# : ref currentVelocity ; ici l'objet passé porte la vélocité.
        public static float SmoothDamp(float current, float target, ref float currentVelocity, float smoothTime, float maxSpeed = float.PositiveInfinity, float deltaTime = -1f) => default;
        public static float SmoothDampAngle(float current, float target, ref float currentVelocity, float smoothTime, float maxSpeed = float.PositiveInfinity, float deltaTime = -1f) => default;

        /// C# : surcharge entière.
        public static int Abs(int value) => default;

        /// C# : surcharge entière.
        public static int Min(int a, int b) => default;

        /// C# : surcharge entière.
        public static int Max(int a, int b) => default;

        /// C# : surcharge entière.
        public static int Clamp(int value, int min, int max) => default;
    }

    /// UnityEngine.Random : hasard (Range max exclusif pour les entiers).
    public static class Random
    {
        public static float value { get; }
        public static Vector3 insideUnitSphere { get; }
        public static Vector2 insideUnitCircle { get; }
        public static Vector3 onUnitSphere { get; }
        public static Quaternion rotation { get; }
        public static float Range(float min, float max) => default;
        public static void InitState(int seed) { }
        public static Color ColorHSV(float hueMin = 0f, float hueMax = 0f, float saturationMin = 0f, float saturationMax = 0f, float valueMin = 0f, float valueMax = 0f, float alphaMin = 0f, float alphaMax = 0f) => default;

        /// C# : surcharge entière (max exclusif), écrasée par l’alias number côté TypeScript.
        public static int Range(int minInclusive, int maxExclusive) => default;
    }

    /// UnityEngine.KeyCode : touches clavier / manette (sous-ensemble courant).
    public enum KeyCode
    {
        None = 0,
        Backspace = 8,
        Tab = 9,
        Return = 13,
        Escape = 27,
        Space = 32,
        Alpha0 = 48,
        Alpha1 = 49,
        Alpha2 = 50,
        Alpha3 = 51,
        Alpha4 = 52,
        Alpha5 = 53,
        Alpha6 = 54,
        Alpha7 = 55,
        Alpha8 = 56,
        Alpha9 = 57,
        A = 97,
        B = 98,
        C = 99,
        D = 100,
        E = 101,
        F = 102,
        G = 103,
        H = 104,
        I = 105,
        J = 106,
        K = 107,
        L = 108,
        M = 109,
        N = 110,
        O = 111,
        P = 112,
        Q = 113,
        R = 114,
        S = 115,
        T = 116,
        U = 117,
        V = 118,
        W = 119,
        X = 120,
        Y = 121,
        Z = 122,
        F1 = 282,
        F2 = 283,
        F3 = 284,
        F4 = 285,
        F5 = 286,
        F6 = 287,
        F7 = 288,
        F8 = 289,
        F9 = 290,
        F10 = 291,
        F11 = 292,
        F12 = 293,
        LeftShift = 304,
        RightShift = 303,
        LeftControl = 306,
        RightControl = 305,
        LeftAlt = 308,
        RightAlt = 307,
        UpArrow = 273,
        DownArrow = 274,
        RightArrow = 275,
        LeftArrow = 276,
        Insert = 277,
        Home = 278,
        End = 279,
        PageUp = 280,
        PageDown = 281,
        Delete = 127,
        Mouse0 = 323,
        Mouse1 = 324,
        Mouse2 = 325,
        JoystickButton0 = 330,
        JoystickButton1 = 331,
        JoystickButton2 = 332,
        JoystickButton3 = 333,
    }

    /// UnityEngine.Input : clavier / souris / axes (desktop surtout).
    public static class Input
    {
        public static Vector3 mousePosition { get; }
        public static bool anyKey { get; }
        public static bool anyKeyDown { get; }
        public static int touchCount { get; }
        public static bool GetKey(KeyCode key) => default;
        public static bool GetKey(string name) => default;
        public static bool GetKeyDown(KeyCode key) => default;
        public static bool GetKeyDown(string name) => default;
        public static bool GetKeyUp(KeyCode key) => default;
        public static bool GetKeyUp(string name) => default;
        public static bool GetMouseButton(int button) => default;
        public static bool GetMouseButtonDown(int button) => default;
        public static bool GetMouseButtonUp(int button) => default;
        public static float GetAxis(string axisName) => default;
        public static float GetAxisRaw(string axisName) => default;
        public static bool GetButton(string buttonName) => default;
        public static bool GetButtonDown(string buttonName) => default;
        public static bool GetButtonUp(string buttonName) => default;
    }

    /// UnityEngine.RuntimePlatform : plateforme d'exécution (sous-ensemble).
    public enum RuntimePlatform
    {
        OSXEditor = 0,
        OSXPlayer = 1,
        WindowsPlayer = 2,
        WindowsEditor = 7,
        Android = 11,
        LinuxPlayer = 13,
        LinuxEditor = 16,
        WebGLPlayer = 17,
    }

    /// UnityEngine.Application : informations sur l'application.
    public static class Application
    {
        public static RuntimePlatform platform { get; }
        public static bool isEditor { get; }
        public static bool isPlaying { get; }
        public static bool isMobilePlatform { get; }
        public static string version { get; }
        public static string unityVersion { get; }
        public static int targetFrameRate { get; set; }
        public static void Quit() { }
    }

    /// UnityEngine.CursorLockMode : verrouillage du curseur souris.
    public enum CursorLockMode
    {
        None = 0,
        Locked = 1,
        Confined = 2,
    }

    /// UnityEngine.Cursor : curseur souris (desktop).
    public static class Cursor
    {
        public static bool visible { get; set; }
        public static CursorLockMode lockState { get; set; }
    }

    /// UnityEngine.QueryTriggerInteraction : triggers dans les raycasts.
    public enum QueryTriggerInteraction
    {
        UseGlobal = 0,
        Ignore = 1,
        Collide = 2,
    }

    /// UnityEngine.RaycastHit : résultat d'un raycast physique.
    public struct RaycastHit
    {
        public Vector3 point { get; }
        public Vector3 normal { get; }
        public float distance { get; }
        public Collider collider { get; }
        public Rigidbody rigidbody { get; }
        public Transform transform { get; }
        public Vector2 textureCoord { get; }
        public Vector3 barycentricCoordinate { get; }
    }

    /// UnityEngine.Physics : raycasts et requêtes physiques. C# : Physics.Raycast(ray, out hit,
    /// maxDistance) ; dans le dialecte, passer un RaycastHit en deuxième argument, il reçoit le
    /// résultat.
    public static class Physics
    {
        public static Vector3 gravity { get; set; }
        public static bool queriesHitTriggers { get; set; }
        public static bool Raycast(Ray ray, float maxDistance = float.PositiveInfinity, int layerMask = -5, QueryTriggerInteraction queryTriggerInteraction = QueryTriggerInteraction.UseGlobal) => default;
        public static bool Raycast(Ray ray, out RaycastHit hitInfo, float maxDistance = float.PositiveInfinity, int layerMask = -5, QueryTriggerInteraction queryTriggerInteraction = QueryTriggerInteraction.UseGlobal) => default;
        public static bool Raycast(Vector3 origin, Vector3 direction, float maxDistance = float.PositiveInfinity, int layerMask = -5, QueryTriggerInteraction queryTriggerInteraction = QueryTriggerInteraction.UseGlobal) => default;
        public static bool Raycast(Vector3 origin, Vector3 direction, out RaycastHit hitInfo, float maxDistance = float.PositiveInfinity, int layerMask = -5, QueryTriggerInteraction queryTriggerInteraction = QueryTriggerInteraction.UseGlobal) => default;
        public static RaycastHit[] RaycastAll(Ray ray, float maxDistance = float.PositiveInfinity, int layerMask = -5, QueryTriggerInteraction queryTriggerInteraction = QueryTriggerInteraction.UseGlobal) => default;
        public static bool Linecast(Vector3 start, Vector3 end, int layerMask = -5, QueryTriggerInteraction queryTriggerInteraction = QueryTriggerInteraction.UseGlobal) => default;
        public static bool SphereCast(Ray ray, float radius, float maxDistance = float.PositiveInfinity, int layerMask = -5, QueryTriggerInteraction queryTriggerInteraction = QueryTriggerInteraction.UseGlobal) => default;
        public static Collider[] OverlapSphere(Vector3 position, float radius, int layerMask = -5, QueryTriggerInteraction queryTriggerInteraction = QueryTriggerInteraction.UseGlobal) => default;
        public static Collider[] OverlapBox(Vector3 center, Vector3 halfExtents, Quaternion orientation = default, int layerMask = -5, QueryTriggerInteraction queryTriggerInteraction = QueryTriggerInteraction.UseGlobal) => default;
        public static bool CheckSphere(Vector3 position, float radius, int layerMask = -5, QueryTriggerInteraction queryTriggerInteraction = QueryTriggerInteraction.UseGlobal) => default;
        public static bool CheckBox(Vector3 center, Vector3 halfExtents, Quaternion orientation = default, int layerMask = -5, QueryTriggerInteraction queryTriggerInteraction = QueryTriggerInteraction.UseGlobal) => default;
        public static void IgnoreCollision(Collider collider1, Collider collider2, bool ignore = false) { }
        public static bool GetIgnoreLayerCollision(int layer1, int layer2) => default;
        public static void IgnoreLayerCollision(int layer1, int layer2, bool ignore = false) { }
    }

    /// UnityEngine.PhysicMaterial : frottement et rebond d'un collider.
    public class PhysicMaterial : Object
    {
        public float dynamicFriction { get; set; }
        public float staticFriction { get; set; }
        public float bounciness { get; set; }
    }

    /// UnityEngine.Collider : forme de collision / trigger.
    public abstract class Collider : Component
    {
        public bool enabled { get; set; }
        public bool isTrigger { get; set; }
        public Rigidbody attachedRigidbody { get; }
        public Bounds bounds { get; }
        public PhysicMaterial material { get; set; }
        public PhysicMaterial sharedMaterial { get; set; }
        public Vector3 ClosestPoint(Vector3 position) => default;
        public bool Raycast(Ray ray, out RaycastHit hitInfo, float maxDistance) => default;
    }

    /// UnityEngine.BoxCollider : collider boîte.
    public class BoxCollider : Collider
    {
        public Vector3 center { get; set; }
        public Vector3 size { get; set; }
    }

    /// UnityEngine.SphereCollider : collider sphère.
    public class SphereCollider : Collider
    {
        public Vector3 center { get; set; }
        public float radius { get; set; }
    }

    /// UnityEngine.CapsuleCollider : collider capsule.
    public class CapsuleCollider : Collider
    {
        public Vector3 center { get; set; }
        public float radius { get; set; }
        public float height { get; set; }
        public int direction { get; set; }
    }

    /// UnityEngine.MeshCollider : collider sur la géométrie d'un mesh.
    public class MeshCollider : Collider
    {
        public Mesh sharedMesh { get; set; }
        public bool convex { get; set; }
    }

    /// UnityEngine.ForceMode : mode d'application d'une force.
    public enum ForceMode
    {
        Force = 0,
        Acceleration = 1,
        Impulse = 2,
        VelocityChange = 3,
    }

    /// UnityEngine.RigidbodyConstraints : axes figés d'un Rigidbody.
    public enum RigidbodyConstraints
    {
        None = 0,
        FreezePositionX = 2,
        FreezePositionY = 4,
        FreezePositionZ = 8,
        FreezeRotationX = 16,
        FreezeRotationY = 32,
        FreezeRotationZ = 64,
        FreezePosition = 14,
        FreezeRotation = 112,
        FreezeAll = 126,
    }

    /// UnityEngine.CollisionDetectionMode : détection de collision.
    public enum CollisionDetectionMode
    {
        Discrete = 0,
        Continuous = 1,
        ContinuousDynamic = 2,
        ContinuousSpeculative = 3,
    }

    /// UnityEngine.Rigidbody : corps physique dynamique.
    public class Rigidbody : Component
    {
        public Vector3 velocity { get; set; }
        public Vector3 angularVelocity { get; set; }
        public float mass { get; set; }
        public float drag { get; set; }
        public float angularDrag { get; set; }
        public bool useGravity { get; set; }
        public bool isKinematic { get; set; }
        public bool freezeRotation { get; set; }
        public bool detectCollisions { get; set; }
        public RigidbodyConstraints constraints { get; set; }
        public CollisionDetectionMode collisionDetectionMode { get; set; }
        public Vector3 position { get; set; }
        public Quaternion rotation { get; set; }
        public Vector3 centerOfMass { get; set; }
        public Vector3 worldCenterOfMass { get; }
        public float maxAngularVelocity { get; set; }
        public float sleepThreshold { get; set; }
        public void AddForce(Vector3 force, ForceMode mode = ForceMode.Force) { }
        public void AddForceAtPosition(Vector3 force, Vector3 position, ForceMode mode = ForceMode.Force) { }
        public void AddTorque(Vector3 torque, ForceMode mode = ForceMode.Force) { }
        public void AddExplosionForce(float explosionForce, Vector3 explosionPosition, float explosionRadius, float upwardsModifier = 0f, ForceMode mode = ForceMode.Force) { }
        public void MovePosition(Vector3 position) { }
        public void MoveRotation(Quaternion rotation) { }
        public void Sleep() { }
        public void WakeUp() { }
        public bool IsSleeping() => default;
        public Vector3 GetPointVelocity(Vector3 worldPoint) => default;
        public Vector3 ClosestPointOnBounds(Vector3 position) => default;
    }

    /// UnityEngine.CollisionFlags : résultat de CharacterController.Move.
    public enum CollisionFlags
    {
        None = 0,
        Sides = 1,
        Above = 2,
        Below = 4,
        CollidedSides = 1,
        CollidedAbove = 2,
        CollidedBelow = 4,
    }

    /// UnityEngine.CharacterController : contrôleur de personnage capsule.
    public class CharacterController : Collider
    {
        public bool isGrounded { get; }
        public Vector3 velocity { get; }
        public float height { get; set; }
        public float radius { get; set; }
        public Vector3 center { get; set; }
        public float slopeLimit { get; set; }
        public float stepOffset { get; set; }
        public float skinWidth { get; set; }
        public float minMoveDistance { get; set; }
        public CollisionFlags Move(Vector3 motion) => default;
        public bool SimpleMove(Vector3 speed) => default;
    }

    /// UnityEngine.Joint : liaison physique de base.
    public abstract class Joint : Component
    {
        public Rigidbody connectedBody { get; set; }
        public float breakForce { get; set; }
        public float breakTorque { get; set; }
        public Vector3 currentForce { get; }
        public Vector3 currentTorque { get; }
    }

    /// UnityEngine.HingeJoint : charnière (porte, levier).
    public class HingeJoint : Joint
    {
        public Vector3 anchor { get; set; }
        public Vector3 axis { get; set; }
        public bool useLimits { get; set; }
        public bool useMotor { get; set; }
        public bool useSpring { get; set; }
        public float angle { get; }
        public float velocity { get; }
    }

    /// UnityEngine.SpringJoint : ressort physique.
    public class SpringJoint : Joint
    {
        public Vector3 anchor { get; set; }
        public float spring { get; set; }
        public float damper { get; set; }
        public float minDistance { get; set; }
        public float maxDistance { get; set; }
    }

    /// UnityEngine.FixedJoint : liaison rigide.
    public class FixedJoint : Joint
    {
        public Vector3 anchor { get; set; }
    }

    /// UnityEngine.Shader : programme de rendu d'un matériau.
    public class Shader : Object
    {
        public static Shader Find(string name) => default;
        public bool isSupported { get; }
    }

    /// UnityEngine.Texture : base des textures.
    public abstract class Texture : Object
    {
        public int width { get; set; }
        public int height { get; set; }
        public bool isReadable { get; }
    }

    /// UnityEngine.Texture2D : texture 2D modifiable par code.
    public class Texture2D : Texture
    {
        public Texture2D(int width, int height) { }
        public Color GetPixel(int x, int y) => default;
        public void SetPixel(int x, int y, Color color) { }
        public Color[] GetPixels() => default;
        public void SetPixels(Color[] colors) { }
        public void Apply(bool updateMipmaps = true, bool makeNoLongerReadable = false) { }
        public static Texture2D blackTexture { get; }
        public static Texture2D whiteTexture { get; }
    }

    /// UnityEngine.Sprite : image 2D pour l'UI.
    public class Sprite : Object
    {
        public Texture2D texture { get; }
        public Rect rect { get; }
        public Vector2 pivot { get; }
        public Bounds bounds { get; }
        public static Sprite Create(Texture2D texture, Rect rect, Vector2 pivot, float pixelsPerUnit = 100f) => default;
    }

    /// UnityEngine.Font : police de caractères (UI legacy).
    public class Font : Object
    {
        public int fontSize { get; }
    }

    /// UnityEngine.Material : matériau de rendu, paramètres de shader.
    public class Material : Object
    {
        public Material(Shader shader) { }
        public Shader shader { get; set; }
        public Color color { get; set; }
        public Texture mainTexture { get; set; }
        public Vector2 mainTextureOffset { get; set; }
        public Vector2 mainTextureScale { get; set; }
        public int renderQueue { get; set; }
        public void SetColor(string name, Color value) { }
        public Color GetColor(string name) => default;
        public void SetFloat(string name, float value) { }
        public float GetFloat(string name) => default;
        public void SetInt(string name, int value) { }
        public int GetInt(string name) => default;
        public void SetVector(string name, Vector4 value) { }
        public Vector4 GetVector(string name) => default;
        public void SetTexture(string name, Texture value) { }
        public Texture GetTexture(string name) => default;
        public void SetTextureOffset(string name, Vector2 value) { }
        public void SetTextureScale(string name, Vector2 value) { }
        public bool HasProperty(string name) => default;
        public void EnableKeyword(string keyword) { }
        public void DisableKeyword(string keyword) { }
        public bool IsKeywordEnabled(string keyword) => default;
        public void CopyPropertiesFromMaterial(Material mat) { }
    }

    /// UnityEngine.Mesh : géométrie (sommets, triangles, UV).
    public class Mesh : Object
    {
        public Vector3[] vertices { get; set; }
        public Vector3[] normals { get; set; }
        public Vector2[] uv { get; set; }
        public int[] triangles { get; set; }
        public Color[] colors { get; set; }
        public Bounds bounds { get; set; }
        public int vertexCount { get; }
        public bool isReadable { get; }
        public void Clear() { }
        public void RecalculateNormals() { }
        public void RecalculateBounds() { }
        public void RecalculateTangents() { }
    }

    /// UnityEngine.MeshFilter : porte le Mesh rendu par un MeshRenderer.
    public class MeshFilter : Component
    {
        public Mesh mesh { get; set; }
        public Mesh sharedMesh { get; set; }
    }

    /// UnityEngine.Renderer : base des composants qui dessinent.
    public abstract class Renderer : Component
    {
        public bool enabled { get; set; }
        public Material material { get; set; }
        public Material sharedMaterial { get; set; }
        public Material[] materials { get; set; }
        public Material[] sharedMaterials { get; set; }
        public Bounds bounds { get; }
        public bool isVisible { get; }
        public int sortingOrder { get; set; }
        public string sortingLayerName { get; set; }
        public ShadowCastingMode shadowCastingMode { get; set; }
        public bool receiveShadows { get; set; }
    }

    /// UnityEngine.MeshRenderer : rend un MeshFilter.
    public class MeshRenderer : Renderer
    {
    }

    /// UnityEngine.SkinnedMeshRenderer : mesh déformé par un squelette.
    public class SkinnedMeshRenderer : Renderer
    {
        public Mesh sharedMesh { get; set; }
        public Transform rootBone { get; set; }
        public Transform[] bones { get; set; }
        public SkinQuality quality { get; set; }
        public bool updateWhenOffscreen { get; set; }
    }

    /// UnityEngine.SkinQuality : qualité de skinning.
    public enum SkinQuality
    {
        Auto = 0,
        Bone1 = 1,
        Bone2 = 2,
        Bone4 = 4,
    }

    /// UnityEngine.LineRenderer : ligne 3D entre points.
    public class LineRenderer : Renderer
    {
        public int positionCount { get; set; }
        public float startWidth { get; set; }
        public float endWidth { get; set; }
        public float widthMultiplier { get; set; }
        public Color startColor { get; set; }
        public Color endColor { get; set; }
        public bool useWorldSpace { get; set; }
        public bool loop { get; set; }
        public int numCornerVertices { get; set; }
        public int numCapVertices { get; set; }
        public void SetPosition(int index, Vector3 position) { }
        public Vector3 GetPosition(int index) => default;
        public void SetPositions(Vector3[] positions) { }
        public int GetPositions(Vector3[] positions) => default;
        public void Simplify(float tolerance) { }
    }

    /// UnityEngine.TrailRenderer : traînée derrière un objet en mouvement.
    public class TrailRenderer : Renderer
    {
        public float time { get; set; }
        public float startWidth { get; set; }
        public float endWidth { get; set; }
        public float widthMultiplier { get; set; }
        public Color startColor { get; set; }
        public Color endColor { get; set; }
        public bool emitting { get; set; }
        public int positionCount { get; }
        public void Clear() { }
        public void SetPosition(int index, Vector3 position) { }
        public Vector3 GetPosition(int index) => default;
    }

    /// UnityEngine.TextMesh : texte 3D simple (legacy).
    public class TextMesh : Component
    {
        public string text { get; set; }
        public int fontSize { get; set; }
        public float characterSize { get; set; }
        public Color color { get; set; }
        public Font font { get; set; }
        public TextAnchor anchor { get; set; }
        public TextAlignment alignment { get; set; }
    }

    /// UnityEngine.TextAnchor : ancrage d'un TextMesh.
    public enum TextAnchor
    {
        UpperLeft = 0,
        UpperCenter = 1,
        UpperRight = 2,
        MiddleLeft = 3,
        MiddleCenter = 4,
        MiddleRight = 5,
        LowerLeft = 6,
        LowerCenter = 7,
        LowerRight = 8,
    }

    /// UnityEngine.TextAlignment : alignement d'un TextMesh.
    public enum TextAlignment
    {
        Left = 0,
        Center = 1,
        Right = 2,
    }

    /// UnityEngine.LightType : type de lumière.
    public enum LightType
    {
        Spot = 0,
        Directional = 1,
        Point = 2,
        Area = 3,
        Rectangle = 3,
        Disc = 4,
    }

    /// UnityEngine.LightShadows : ombres d'une lumière.
    public enum LightShadows
    {
        None = 0,
        Hard = 1,
        Soft = 2,
    }

    /// UnityEngine.Light : source de lumière.
    public class Light : Behaviour
    {
        public LightType type { get; set; }
        public Color color { get; set; }
        public float intensity { get; set; }
        public float range { get; set; }
        public float spotAngle { get; set; }
        public float innerSpotAngle { get; set; }
        public LightShadows shadows { get; set; }
        public float shadowStrength { get; set; }
        public float bounceIntensity { get; set; }
        public int cullingMask { get; set; }
        public Texture cookie { get; set; }
        public Flare flare { get; set; }
    }

    /// UnityEngine.Flare : halo lumineux.
    public class Flare : Object
    {
    }

    /// UnityEngine.CameraClearFlags : effacement avant rendu caméra.
    public enum CameraClearFlags
    {
        Skybox = 1,
        Color = 2,
        SolidColor = 2,
        Depth = 3,
        Nothing = 4,
    }

    /// UnityEngine.Camera : caméra de rendu (Camera.main).
    public class Camera : Behaviour
    {
        public static Camera main { get; }
        public static Camera current { get; }
        public static int allCamerasCount { get; }
        public float fieldOfView { get; set; }
        public float nearClipPlane { get; set; }
        public float farClipPlane { get; set; }
        public float aspect { get; set; }
        public bool orthographic { get; set; }
        public float orthographicSize { get; set; }
        public Color backgroundColor { get; set; }
        public CameraClearFlags clearFlags { get; set; }
        public int cullingMask { get; set; }
        public float depth { get; set; }
        public int pixelWidth { get; }
        public int pixelHeight { get; }
        public Vector3 velocity { get; }
        public Vector3 ScreenToWorldPoint(Vector3 position) => default;
        public Vector3 WorldToScreenPoint(Vector3 position) => default;
        public Vector3 ViewportToWorldPoint(Vector3 position) => default;
        public Vector3 WorldToViewportPoint(Vector3 position) => default;
        public Ray ScreenPointToRay(Vector3 position) => default;
        public Ray ViewportPointToRay(Vector3 position) => default;
    }

    /// UnityEngine.AudioClip : son chargé.
    public class AudioClip : Object
    {
        public float length { get; }
        public int samples { get; }
        public int frequency { get; }
        public int channels { get; }
        public bool loadInBackground { get; }
    }

    /// UnityEngine.AudioSource : lecture de sons 2D / 3D spatialisés.
    public class AudioSource : Behaviour
    {
        public AudioClip clip { get; set; }
        public float volume { get; set; }
        public float pitch { get; set; }
        public bool loop { get; set; }
        public bool mute { get; set; }
        public bool playOnAwake { get; set; }
        public float spatialBlend { get; set; }
        public float minDistance { get; set; }
        public float maxDistance { get; set; }
        public float dopplerLevel { get; set; }
        public float spread { get; set; }
        public AudioRolloffMode rolloffMode { get; set; }
        public float time { get; set; }
        public bool isPlaying { get; }
        public bool isVirtual { get; }
        public void Play(float delay = 0f) { }
        public void PlayDelayed(float delay) { }
        public void PlayScheduled(double time) { }
        public void PlayOneShot(AudioClip clip, float volumeScale = 1f) { }
        public void Pause() { }
        public void UnPause() { }
        public void Stop() { }
        public static void PlayClipAtPoint(AudioClip clip, Vector3 position, float volume = 1f) { }
    }

    /// UnityEngine.AudioRolloffMode : atténuation du son avec la distance.
    public enum AudioRolloffMode
    {
        Logarithmic = 0,
        Linear = 1,
        Custom = 2,
    }

    /// UnityEngine.AudioListener : oreille de la scène (volume global).
    public class AudioListener : Behaviour
    {
        public static float volume { get; set; }
        public static bool pause { get; set; }
    }

    /// UnityEngine.AnimatorStateInfo : état courant d'un Animator.
    public struct AnimatorStateInfo
    {
        public float normalizedTime { get; }
        public float length { get; }
        public float speed { get; }
        public int fullPathHash { get; }
        public int shortNameHash { get; }
        public bool IsName(string name) => default;
        public bool IsTag(string tag) => default;
    }

    /// UnityEngine.Animator : machine à états d'animation.
    public class Animator : Behaviour
    {
        public float speed { get; set; }
        public bool isInitialized { get; }
        public bool hasRootMotion { get; }
        public bool applyRootMotion { get; set; }
        public AnimatorUpdateMode updateMode { get; set; }
        public AnimatorCullingMode cullingMode { get; set; }
        public bool GetBool(string name) => default;
        public void SetBool(string name, bool value) { }
        public float GetFloat(string name) => default;
        public void SetFloat(string name, float value, float dampTime = 0f, float deltaTime = 0f) { }
        public int GetInteger(string name) => default;
        public void SetInteger(string name, int value) { }
        public void SetTrigger(string name) { }
        public void ResetTrigger(string name) { }
        public void Play(string stateName, int layer = 0, float normalizedTime = 0f) { }
        public void CrossFade(string stateName, float normalizedTransitionDuration, int layer = 0, float normalizedTimeOffset = 0f) { }
        public AnimatorStateInfo GetCurrentAnimatorStateInfo(int layerIndex) => default;
        public AnimatorStateInfo GetNextAnimatorStateInfo(int layerIndex) => default;
        public bool IsInTransition(int layerIndex) => default;
        public void Rebind() { }
        public void Update(float deltaTime) { }
    }

    /// UnityEngine.AnimatorUpdateMode : horloge de l'Animator.
    public enum AnimatorUpdateMode
    {
        Normal = 0,
        AnimatePhysics = 1,
        UnscaledTime = 2,
    }

    /// UnityEngine.AnimatorCullingMode : optimisation hors écran.
    public enum AnimatorCullingMode
    {
        AlwaysAnimate = 0,
        CullUpdateTransforms = 1,
        CullCompletely = 2,
    }

    /// UnityEngine.Animation : animations legacy. Interface fusionnée avec l'interface DOM du même
    /// nom (voir l'en-tête du fichier).
    public class Animation : Component
    {
        public AnimationClip clip { get; set; }
        public bool isPlaying { get; set; }
        public bool playAutomatically { get; set; }
        public WrapMode wrapMode { get; set; }
        public bool Play(string animation = null) => default;
        public void Stop(string name = null) { }
        public void Rewind(string name = null) { }
        public bool IsPlaying(string name) => default;
        public void Blend(string animation, float targetWeight = 0f, float fadeLength = 0f) { }
        public void CrossFade(string animation, float fadeLength = 0f) { }
    }

    /// UnityEngine.AnimationClip : clip d'animation.
    public class AnimationClip : Object
    {
        public float length { get; }
        public float frameRate { get; }
        public WrapMode wrapMode { get; set; }
        public bool isLooping { get; }
    }

    /// UnityEngine.WrapMode : comportement en fin d'animation.
    public enum WrapMode
    {
        Default = 0,
        Once = 1,
        Loop = 2,
        PingPong = 4,
        ClampForever = 8,
    }

    /// UnityEngine.ParticleSystem : système de particules.
    public class ParticleSystem : Component
    {
        public bool isPlaying { get; }
        public bool isPaused { get; }
        public bool isStopped { get; }
        public bool isEmitting { get; }
        public int particleCount { get; }
        public float time { get; }
        public void Play(bool withChildren = false) { }
        public void Pause(bool withChildren = false) { }
        public void Stop(bool withChildren = false, ParticleSystemStopBehavior stopBehavior = ParticleSystemStopBehavior.StopEmittingAndClear) { }
        public void Clear(bool withChildren = false) { }
        public void Emit(int count) { }
        public void Simulate(float t, bool withChildren = false, bool restart = false) { }
    }

    /// UnityEngine.ParticleSystemStopBehavior : arrêt des particules.
    public enum ParticleSystemStopBehavior
    {
        StopEmittingAndClear = 0,
        StopEmitting = 1,
    }

    /// UnityEngine.RenderMode : mode d'affichage d'un Canvas.
    public enum RenderMode
    {
        ScreenSpaceOverlay = 0,
        ScreenSpaceCamera = 1,
        WorldSpace = 2,
    }

    /// UnityEngine.Canvas : surface UI (World Space en VRChat, + VRC UI Shape).
    public class Canvas : Behaviour
    {
        public RenderMode renderMode { get; set; }
        public Camera worldCamera { get; set; }
        public int sortingOrder { get; set; }
        public string sortingLayerName { get; set; }
        public float scaleFactor { get; set; }
        public Canvas rootCanvas { get; }
        public bool isRootCanvas { get; }
        public bool overrideSorting { get; set; }
        public bool pixelPerfect { get; set; }
    }

    /// UnityEngine.FontStyle : style de police.
    public enum FontStyle
    {
        Normal = 0,
        Bold = 1,
        Italic = 2,
        BoldAndItalic = 3,
    }

    /// UnityEngine.HumanBodyBones : os de l'avatar (sous-ensemble courant).
    public enum HumanBodyBones
    {
        Hips = 0,
        LeftUpperLeg = 1,
        RightUpperLeg = 2,
        LeftLowerLeg = 3,
        RightLowerLeg = 4,
        LeftFoot = 5,
        RightFoot = 6,
        Spine = 7,
        Chest = 8,
        Neck = 9,
        Head = 10,
        LeftShoulder = 11,
        RightShoulder = 12,
        LeftUpperArm = 13,
        RightUpperArm = 14,
        LeftLowerArm = 15,
        RightLowerArm = 16,
        LeftHand = 17,
        RightHand = 18,
        LeftToes = 19,
        RightToes = 20,
        LeftEye = 21,
        RightEye = 22,
        Jaw = 23,
        UpperChest = 54,
        LastBone = 55,
    }

    /// UnityEngine.TextureWrapMode : répétition d'une texture.
    public enum TextureWrapMode
    {
        Repeat = 0,
        Clamp = 1,
        Mirror = 2,
        MirrorOnce = 3,
    }

    /// UnityEngine.FilterMode : filtrage d'une texture.
    public enum FilterMode
    {
        Point = 0,
        Bilinear = 1,
        Trilinear = 2,
    }

    /// [Space] / [Space(hauteur)] : espace vertical dans l’Inspector Unity.
    public sealed class SpaceAttribute : Attribute
    {
        public SpaceAttribute(float height = 8f) { }
    }

    /// [TextArea] : champ texte multiligne dans l’Inspector Unity.
    public sealed class TextAreaAttribute : Attribute
    {
        public TextAreaAttribute(int minLines = 3, int maxLines = 3) { }
    }

    /// [Multiline] : champ texte multiligne dans l’Inspector Unity.
    public sealed class MultilineAttribute : Attribute
    {
        public MultilineAttribute(int lines = 3) { }
    }

    /// [Min(valeur)] : valeur minimale dans l’Inspector Unity.
    public sealed class MinAttribute : Attribute
    {
        public MinAttribute(float min) { }
    }

    /// [DisallowMultipleComponent] : un seul exemplaire du composant par objet.
    public sealed class DisallowMultipleComponentAttribute : Attribute
    {
        public DisallowMultipleComponentAttribute() { }
    }

    /// [DefaultExecutionOrder(ordre)] : ordre d’exécution des messages Unity.
    public sealed class DefaultExecutionOrderAttribute : Attribute
    {
        public DefaultExecutionOrderAttribute(int order) { }
    }
}

namespace VRC.Udon.Common.Interfaces
{
    /// [NetworkCallable] : méthode appelable par SendCustomNetworkEvent avec arguments (SDK
    /// récent).
    public sealed class NetworkCallableAttribute : Attribute
    {
        public NetworkCallableAttribute() { }
    }

    /// VRC.Udon.Common.Interfaces.NetworkEventTarget : destinataires d'un événement réseau.
    public enum NetworkEventTarget
    {
        All = 0,
        Owner = 1,
    }
}

namespace System
{
    /// System.Convert : conversions de types, exposé à Udon.
    public static class Convert
    {
        public static bool ToBoolean(object value) => default;
        public static byte ToByte(object value) => default;
        public static char ToChar(object value) => default;
        public static double ToDouble(object value) => default;
        public static int ToInt32(object value) => default;
        public static long ToInt64(object value) => default;
        public static float ToSingle(object value) => default;
        public static string ToString(object value) => default;
        public static uint ToUInt32(object value) => default;
    }

    /// System.DateTime : date et heure.
    public struct DateTime
    {
        public static DateTime Now { get; }
        public static DateTime UtcNow { get; }
        public static DateTime Today { get; }
        public int Year { get; }
        public int Month { get; }
        public int Day { get; }
        public int Hour { get; }
        public int Minute { get; }
        public int Second { get; }
        public int Millisecond { get; }
        public string ToString() => default;
    }

    /// System.TimeSpan : durée.
    public struct TimeSpan
    {
        public double TotalSeconds { get; }
        public double TotalMilliseconds { get; }
        public double TotalMinutes { get; }
        public double TotalHours { get; }
        public double TotalDays { get; }
        public static TimeSpan FromSeconds(double value) => default;
        public static TimeSpan FromMilliseconds(double value) => default;
        public static TimeSpan FromMinutes(double value) => default;
        public string ToString() => default;
    }

    /// System.String : chaîne de caractères (string). Côté TypeScript, la lib du langage couvre ces
    /// membres.
    /// Alias imbriqué réel : string.
    public class String
    {
        /// Nombre de caractères.
        public int Length { get; }
        public bool Contains(string value) => default;
        public bool StartsWith(string value) => default;
        public bool EndsWith(string value) => default;
        public int IndexOf(string value) => default;
        public string Substring(int startIndex, int length = -1) => default;
        public string Replace(string oldValue, string newValue) => default;
        public string ToLower() => default;
        public string ToUpper() => default;
        public string Trim() => default;
        public string[] Split(params char[] separator) => default;
        public bool Equals(string value) => default;
        public override string ToString() => default;
        public static string Format(string format, params object[] args) => default;
        public static bool IsNullOrEmpty(string value) => default;
        public static bool IsNullOrWhiteSpace(string value) => default;
        public static string Join(string separator, params string[] values) => default;
        public static string Concat(params object[] args) => default;
        public static string Empty { get; }
    }

    /// [NonSerialized] : champ exclu de la sérialisation Unity.
    public sealed class NonSerializedAttribute : Attribute
    {
        public NonSerializedAttribute() { }
    }

    /// [Serializable] : type sérialisable par Unity.
    public sealed class SerializableAttribute : Attribute
    {
        public SerializableAttribute() { }
    }
}

namespace UnityEngine.Rendering
{
    /// UnityEngine.Rendering.ShadowCastingMode : ombres projetées.
    public enum ShadowCastingMode
    {
        Off = 0,
        On = 1,
        TwoSided = 2,
        ShadowsOnly = 3,
    }
}

namespace UnityEngine.Events
{
    /// UnityEngine.Events.UnityEvent : événement Inspector sans argument (Button.onClick).
    public class UnityEvent
    {
        public void AddListener(Action call) { }
        public void RemoveListener(Action call) { }
        public void RemoveAllListeners() { }
        public void Invoke() { }
    }

    /// UnityEngine.Events.UnityEvent : événement Inspector (Button.onClick...).
    public class UnityEvent<T>
    {
        public void AddListener(Action<T> call) { }
        public void RemoveListener(Action<T> call) { }
        public void RemoveAllListeners() { }
        public void Invoke(T arg) { }
    }
}

namespace UnityEngine.EventSystems
{
    /// UnityEngine.EventSystems.UIBehaviour : base des composants UI.
    public abstract class UIBehaviour : MonoBehaviour
    {
        public bool IsActive() => default;
        public bool IsDestroyed() => default;
    }
}

namespace UnityEngine.UI
{
    /// UnityEngine.UI.Graphic : élément UI dessinable.
    public abstract class Graphic : UIBehaviour
    {
        public Color color { get; set; }
        public Material material { get; set; }
        public bool raycastTarget { get; set; }
        public RectTransform rectTransform { get; }
        public Canvas canvas { get; }
        public void SetAllDirty() { }
        public void SetLayoutDirty() { }
        public void SetVerticesDirty() { }
        public void SetMaterialDirty() { }
        public void CrossFadeColor(Color targetColor, float duration, bool ignoreTimeScale, bool useAlpha) { }
        public void CrossFadeAlpha(float alpha, float duration, bool ignoreTimeScale) { }
    }

    /// UnityEngine.UI.MaskableGraphic : Graphic masquable (Image, Text).
    public abstract class MaskableGraphic : Graphic
    {
        public bool maskable { get; set; }
        public bool isMaskingGraphic { get; set; }
    }

    /// UnityEngine.UI.Selectable : élément UI interactif.
    public abstract class Selectable : UIBehaviour
    {
        public bool interactable { get; set; }
        public Graphic targetGraphic { get; set; }
        public void Select() { }
    }

    /// UnityEngine.UI.CanvasScaler : mise à l'échelle d'un Canvas.
    public class CanvasScaler : UIBehaviour
    {
        public CanvasScalerScaleMode uiScaleMode { get; set; }
        public Vector2 referenceResolution { get; set; }
        public float scaleFactor { get; set; }
        public float referencePixelsPerUnit { get; set; }
        public float dynamicPixelsPerUnit { get; set; }
    }

    /// UnityEngine.UI.CanvasScaler.ScaleMode : mode du CanvasScaler.
    public enum CanvasScalerScaleMode
    {
        ConstantPixelSize = 0,
        ScaleWithScreenSize = 1,
        ConstantPhysicalSize = 2,
    }

    /// UnityEngine.UI.GraphicRaycaster : raycast UI (laser VRChat via UI Shape).
    public class GraphicRaycaster : Component
    {
        public bool ignoreReversedGraphics { get; set; }
        public GraphicRaycasterBlockingObjects blockingObjects { get; set; }
    }

    /// UnityEngine.UI.GraphicRaycaster.BlockingObjects : blocage du raycast UI.
    public enum GraphicRaycasterBlockingObjects
    {
        None = 0,
        TwoD = 1,
        ThreeD = 2,
        All = 3,
    }

    /// UnityEngine.UI.Button : bouton UI (onClick branché dans l'Inspector).
    public class Button : Selectable
    {
        public UnityEvent onClick { get; set; }
    }

    /// UnityEngine.UI.Toggle : case à cocher UI.
    public class Toggle : Selectable
    {
        public bool isOn { get; set; }
        public UnityEvent<bool> onValueChanged { get; set; }
        public Graphic graphic { get; set; }
        public void SetIsOnWithoutNotify(bool value) { }
    }

    /// UnityEngine.UI.Slider : curseur UI.
    public class Slider : Selectable
    {
        public float value { get; set; }
        public float minValue { get; set; }
        public float maxValue { get; set; }
        public bool wholeNumbers { get; set; }
        public float normalizedValue { get; set; }
        public UnityEvent<float> onValueChanged { get; set; }
        public void SetValueWithoutNotify(float input) { }
    }

    /// UnityEngine.UI.InputField : champ de saisie UI legacy.
    public class InputField : Selectable
    {
        public string text { get; set; }
        public int characterLimit { get; set; }
        public bool readOnly { get; set; }
        public bool isFocused { get; set; }
        public Graphic placeholder { get; set; }
        public UnityEvent<string> onValueChanged { get; set; }
        public UnityEvent<string> onEndEdit { get; set; }
        public void ActivateInputField() { }
        public void DeactivateInputField() { }
        public void SetTextWithoutNotify(string input) { }
    }

    /// UnityEngine.UI.ScrollRect : zone défilante UI.
    public class ScrollRect : UIBehaviour
    {
        public RectTransform content { get; set; }
        public bool horizontal { get; set; }
        public bool vertical { get; set; }
        public Vector2 velocity { get; set; }
        public Vector2 normalizedPosition { get; set; }
        public float horizontalNormalizedPosition { get; set; }
        public float verticalNormalizedPosition { get; set; }
        public UnityEvent<Vector2> onValueChanged { get; set; }
        public void StopMovement() { }
    }

    /// UnityEngine.UI.Dropdown : liste déroulante UI legacy.
    public class Dropdown : Selectable
    {
        public int value { get; set; }
        public DropdownOptionData[] options { get; set; }
        public Graphic captionText { get; set; }
        public UnityEvent<int> onValueChanged { get; set; }
        public void ClearOptions() { }
        public void AddOptions(string[] options) { }
        public void RefreshShownValue() { }
        public void Show() { }
        public void Hide() { }
        public void SetValueWithoutNotify(int input) { }
    }

    /// UnityEngine.UI.Dropdown.OptionData : une option de Dropdown.
    public class DropdownOptionData
    {
        public DropdownOptionData(string text = null, Sprite image = default) { }
        public string text { get; set; }
        public Sprite image { get; set; }
    }

    /// UnityEngine.UI.Image : image UI. Interface fusionnée avec le constructeur DOM du même nom
    /// (voir l'en-tête du fichier).
    public class Image : MaskableGraphic
    {
        public Sprite sprite { get; set; }
        public Sprite overrideSprite { get; set; }
        public ImageType type { get; set; }
        public ImageFillMethod fillMethod { get; set; }
        public float fillAmount { get; set; }
        public bool fillClockwise { get; set; }
        public int fillOrigin { get; set; }
        public bool preserveAspect { get; set; }
        public void SetNativeSize() { }
    }

    /// UnityEngine.UI.Image.Type : mode d'affichage d'une Image UI.
    public enum ImageType
    {
        Simple = 0,
        Sliced = 1,
        Tiled = 2,
        Filled = 3,
    }

    /// UnityEngine.UI.Image.FillMethod : remplissage d'une Image UI.
    public enum ImageFillMethod
    {
        Horizontal = 0,
        Vertical = 1,
        Radial90 = 2,
        Radial180 = 3,
        Radial360 = 4,
    }

    /// UnityEngine.UI.Text : texte UI legacy. Interface fusionnée avec l'interface DOM du même nom
    /// (voir l'en-tête du fichier) ; en VRChat, préférer TextMeshProUGUI.
    public class Text : MaskableGraphic
    {
        public string text { get; set; }
        public Font font { get; set; }
        public int fontSize { get; set; }
        public FontStyle fontStyle { get; set; }
        public TextAnchor alignment { get; set; }
        public float lineSpacing { get; set; }
        public float preferredWidth { get; }
        public float preferredHeight { get; }
    }
}

namespace TMPro
{
    /// TMPro.TextAlignmentOptions : alignement TextMeshPro (sous-ensemble).
    public enum TextAlignmentOptions
    {
        TopLeft = 257,
        Top = 258,
        TopRight = 260,
        Left = 513,
        Center = 514,
        Right = 516,
        BottomLeft = 1025,
        Bottom = 1026,
        BottomRight = 1028,
    }

    /// TMPro.TMP_Text : base des textes TextMeshPro.
    public abstract class TMP_Text : MaskableGraphic
    {
        public string text { get; set; }
        public float fontSize { get; set; }
        public float fontSizeMin { get; set; }
        public float fontSizeMax { get; set; }
        public bool enableAutoSizing { get; set; }
        public TextAlignmentOptions alignment { get; set; }
        public Bounds textBounds { get; }
        public void ForceMeshUpdate() { }
    }

    /// TMPro.TextMeshProUGUI : texte TextMeshPro sur Canvas.
    public class TextMeshProUGUI : TMP_Text
    {
    }

    /// TMPro.TextMeshPro : texte TextMeshPro 3D dans le monde.
    public class TextMeshPro : TMP_Text
    {
    }

    /// TMPro.TMP_InputField : champ de saisie TextMeshPro.
    public class TMP_InputField : Selectable
    {
        public string text { get; set; }
        public int characterLimit { get; set; }
        public bool readOnly { get; set; }
        public bool isFocused { get; set; }
        public Graphic placeholder { get; set; }
        public TMP_Text textComponent { get; set; }
        public UnityEvent<string> onValueChanged { get; set; }
        public UnityEvent<string> onEndEdit { get; set; }
        public UnityEvent<string> onSelect { get; set; }
        public UnityEvent<string> onDeselect { get; set; }
        public void ActivateInputField() { }
        public void DeactivateInputField() { }
        public void SetTextWithoutNotify(string input) { }
    }

    /// TMPro.TMP_Dropdown : liste déroulante TextMeshPro.
    public class TMP_Dropdown : Selectable
    {
        public int value { get; set; }
        public TMP_DropdownOptionData[] options { get; set; }
        public TMP_Text captionText { get; set; }
        public UnityEvent<int> onValueChanged { get; set; }
        public void ClearOptions() { }
        public void AddOptions(string[] options) { }
        public void RefreshShownValue() { }
        public void Show() { }
        public void Hide() { }
        public void SetValueWithoutNotify(int input) { }
    }

    /// TMPro.TMP_Dropdown.OptionData : une option de TMP_Dropdown.
    public class TMP_DropdownOptionData
    {
        public TMP_DropdownOptionData(string text = null, Sprite image = default) { }
        public string text { get; set; }
        public Sprite image { get; set; }
    }
}

namespace VRC.Udon.Common.Enums
{
    /// VRC.Udon.Common.Enums.EventTiming : moment d'exécution d'un événement différé.
    public enum EventTiming
    {
        Update = 0,
        LateUpdate = 1,
        FixedUpdate = 2,
        PostLateUpdate = 3,
    }
}

namespace VRC.Udon.Common
{
    /// VRC.Udon.Common.HandType : main concernée par un événement d'input.
    public enum HandType
    {
        LEFT = 0,
        RIGHT = 1,
    }

    /// VRC.Udon.Common.UdonInputEventArgs : arguments des événements Input*.
    public class UdonInputEventArgs
    {
        public HandType handType { get; }
        public float floatValue { get; }
        public bool boolValue { get; }
    }

    /// VRC.Udon.Common.SerializationResult : résultat de OnPostSerialization.
    public struct SerializationResult
    {
        public bool success { get; }
        public int byteCount { get; }
    }
}

namespace VRC.SDK3.Video.Components
{
    /// VRC.SDK3.Video.Components.VideoError : erreurs des lecteurs vidéo.
    public enum VideoError
    {
        Unknown = 0,
        RateLimited = 1,
        PlayerError = 2,
        AccessDenied = 3,
        InvalidURL = 4,
    }

    /// VRC.SDK3.Video.Components.VRCUnityVideoPlayer : lecteur vidéo Unity.
    public class VRCUnityVideoPlayer : BaseVRCVideoPlayer
    {
    }
}

namespace VRC.Udon
{
    /// VRC.Udon.UdonBehaviour : programme Udon attaché à un objet. C'est le type d'un champ
    /// référençant un autre script (SendCustomEvent...).
    public class UdonBehaviour : MonoBehaviour
    {
        /// Texte affiché quand le joueur vise l'objet interactif.
        public string InteractionText { get; set; }

        /// Désactive l'interaction (Interact) sur cet objet.
        public bool DisableInteractive { get; set; }

        /// Appelle une méthode publique de ce programme, localement.
        public void SendCustomEvent(string eventName) { }

        /// Appelle une méthode publique sur les clients visés (All / Owner).
        public void SendCustomNetworkEvent(NetworkEventTarget target, string eventName) { }

        /// Demande l'envoi des variables [UdonSynced] (sync Manual, owner).
        public void RequestSerialization() { }
        public object GetProgramVariable(string name) => default;
        public void SetProgramVariable(string name, object value) { }

        /// Appelle une méthode publique de ce programme après un délai en secondes.
        public void SendCustomEventDelayedSeconds(string eventName, float delaySeconds, EventTiming eventTiming = EventTiming.Update) { }

        /// Appelle une méthode publique de ce programme après un délai en frames.
        public void SendCustomEventDelayedFrames(string eventName, int delayFrames, EventTiming eventTiming = EventTiming.Update) { }

        /// C# : variante avec arguments, pour les méthodes [NetworkCallable] (SDK récent).
        public void SendCustomNetworkEvent(NetworkEventTarget target, string eventName, params object[] parameters) { }
    }
}

namespace VRC.SDKBase
{
    /// VRC.SDKBase.Utilities : utilitaires VRChat.
    public static class Utilities
    {
        /// Vrai si l'objet (joueur, composant...) est valide et non détruit.
        public static bool IsValid(object obj) => default;
    }

    /// VRC.SDKBase.Networking : joueur local, ownership et horloge serveur. Seul l'owner d'un objet
    /// peut modifier ses variables synchronisées : Networking.SetOwner(Networking.LocalPlayer,
    /// gameObject) avant d'écrire.
    public static class Networking
    {
        public static VRCPlayerApi LocalPlayer { get; }
        public static VRCPlayerApi Master { get; }
        public static VRCPlayerApi InstanceOwner { get; }
        public static bool IsMaster { get; }
        public static bool IsInstanceOwner { get; }
        public static bool IsNetworkSettled { get; }
        public static bool IsClogged { get; }
        public static VRCPlayerApi GetOwner(GameObject obj) => default;
        public static bool IsOwner(GameObject obj) => default;
        public static bool IsOwner(VRCPlayerApi player, GameObject obj) => default;
        public static void SetOwner(VRCPlayerApi player, GameObject obj) { }
        public static int GetServerTimeInMilliseconds() => default;
        public static double GetServerTimeInSeconds() => default;
        public static GameObject[] GetPlayerObjects(VRCPlayerApi player) => default;
        public static Component FindComponentInPlayerObjects(VRCPlayerApi player, string componentType) => default;
    }

    /// VRC.SDKBase.VRCPlayerApi : un joueur de l'instance. Networking.LocalPlayer est le joueur
    /// local ; tester Utilities.IsValid avant d'utiliser un joueur reçu en événement.
    public class VRCPlayerApi
    {
        public string displayName { get; }
        public int playerId { get; }
        public bool isLocal { get; }
        public bool isMaster { get; }
        public bool isInstanceOwner { get; }
        public bool isSuper { get; }
        public bool isSuspended { get; }
        public bool isSilenced { get; }
        public bool isVR { get; }
        public bool isInVR { get; }
        public Vector3 GetPosition() => default;
        public Quaternion GetRotation() => default;
        public Vector3 GetVelocity() => default;
        public void SetVelocity(Vector3 velocity) { }
        public void TeleportTo(Vector3 position, Quaternion rotation) { }
        public void TeleportTo(Vector3 position, Quaternion rotation, VRCPlayerApiTeleportOrientation teleportOrientation, bool lerpOnRemote = false) { }
        public void Respawn() { }
        public void Immobilize(bool immobilize) { }
        public void UseAttachedStation() { }
        public bool IsPlayerGrounded() => default;
        public Vector3 GetBonePosition(HumanBodyBones bone) => default;
        public Quaternion GetBoneRotation(HumanBodyBones bone) => default;
        public VRCPlayerApiTrackingData GetTrackingData(VRCPlayerApiTrackingDataType trackingDataType) => default;
        public float GetAvatarEyeHeightAsMeters() => default;
        public void SetAvatarEyeHeightByMeters(float height) { }
        public void SetAvatarEyeHeightByMultiplier(float multiplier) { }
        public float GetAvatarEyeHeightAsMultiplier() => default;
        public void SetRunSpeed(float speed) { }
        public float GetRunSpeed() => default;
        public void SetWalkSpeed(float speed) { }
        public float GetWalkSpeed() => default;
        public void SetStrafeSpeed(float speed) { }
        public float GetStrafeSpeed() => default;
        public void SetJumpImpulse(float impulse) { }
        public float GetJumpImpulse() => default;
        public void SetGravityStrength(float strength) { }
        public float GetGravityStrength() => default;
        public VRCPickup GetPickupInHand(VRCPickupPickupHand hand) => default;
        public void PlayHapticEventInHand(VRCPickupPickupHand hand, float duration, float amplitude, float frequency) { }
        public void SetVoiceDistanceNear(float distance) { }
        public void SetVoiceDistanceFar(float distance) { }
        public void SetVoiceGain(float gain) { }
        public void SetVoiceLowpass(bool enabled) { }
        public void SetAvatarAudioNearRadius(float distance) { }
        public void SetAvatarAudioFarRadius(float distance) { }
        public void SetAvatarAudioGain(float gain) { }
        public void SetAvatarAudioForceSpatial(bool forceSpatial) { }
        public void SetAvatarAudioCustomCurve(bool allow) { }
        public void SetPlayerTag(string tagName, string tagValue) { }
        public string GetPlayerTag(string tagName) => default;
        public void ClearPlayerTags() { }
        public static VRCPlayerApi GetPlayerById(int playerId) => default;
        public static int GetPlayerCount() => default;

        /// C# : remplit le tableau passé et renvoie le nombre de joueurs.
        public static int GetPlayers(VRCPlayerApi[] players) => default;
    }

    /// VRC.SDKBase.VRCPlayerApi.TrackingDataType, déclaré à plat pour le dialecte ;
    /// VRCPlayerApi.TrackingDataType reste utilisable en type via l'alias dans le namespace
    /// ci-dessous.
    /// Alias imbriqué réel : VRCPlayerApi.TrackingDataType.
    public enum VRCPlayerApiTrackingDataType
    {
        Head = 0,
        LeftHand = 1,
        RightHand = 2,
    }

    /// VRC.SDKBase.VRCPlayerApi.TrackingData : pose suivie (tête, mains).
    /// Alias imbriqué réel : VRCPlayerApi.TrackingData.
    public class VRCPlayerApiTrackingData
    {
        public Vector3 position { get; }
        public Quaternion rotation { get; }
    }

    /// VRC.SDKBase.VRCPlayerApi.TeleportOrientation : orientation au téléport.
    /// Alias imbriqué réel : VRCPlayerApi.TeleportOrientation.
    public enum VRCPlayerApiTeleportOrientation
    {
        Default = 0,
        AlignRoomWithSpawnPoint = 1,
        AlignPlayerWithSpawnPoint = 2,
    }

    /// VRC.SDKBase.VRCUrl : URL externe autorisée. Constructible seulement dans l'éditeur Unity
    /// (champ Inspector) ou lue via VRCUrlInputField ; Udon ne peut pas fabriquer une VRCUrl à
    /// l'exécution.
    public class VRCUrl
    {
        public VRCUrl(string url) { }
        public string Get() => default;
        public static VRCUrl Empty { get; }
        public static bool IsNullOrEmpty(VRCUrl vrcUrl) => default;
    }
}

namespace VRC.SDK3.Components
{
    /// VRC.SDK3.Components.VRCPickup.PickupHand : main qui tient un pickup.
    /// Alias imbriqué réel : VRCPickup.PickupHand.
    public enum VRCPickupPickupHand
    {
        None = 0,
        Left = 1,
        Right = 2,
    }

    /// VRC.SDK3.Components.VRCPickup : objet ramassable par les joueurs.
    public class VRCPickup : MonoBehaviour
    {
        public string InteractionText { get; set; }
        public string UseText { get; set; }
        public bool IsHeld { get; }
        public VRCPlayerApi currentPlayer { get; }
        public VRCPickupPickupHand currentHand { get; }
        public bool pickupable { get; set; }
        public bool allowManipulationWhenEquipped { get; set; }
        public float throwVelocityBoostScale { get; set; }
        public float throwVelocityBoostMinSpeed { get; set; }
        public void Drop() { }
    }

    /// VRC.SDK3.Components.VRCStation : siège / station joueur.
    public class VRCStation : MonoBehaviour
    {
        public Transform stationEnterPlayerLocation { get; set; }
        public Transform stationExitPlayerLocation { get; set; }
        public bool disableStationExit { get; set; }
        public void UseStation(VRCPlayerApi player) { }
        public void ExitStation(VRCPlayerApi player) { }
    }

    /// VRC.SDK3.Components.VRCObjectPool : réserve d'objets réutilisables.
    public class VRCObjectPool : MonoBehaviour
    {
        public GameObject[] pool { get; set; }
        public GameObject TryToSpawn() => default;
        public void Return(GameObject obj) { }
    }

    /// VRC.SDK3.Components.VRCObjectSync : synchronisation transform réseau.
    public class VRCObjectSync : MonoBehaviour
    {
        public void Respawn() { }
        public void SetGravity(bool useGravity) { }
        public void SetKinematic(bool kinematic) { }
        public void FlagDiscontinuity() { }
    }

    /// VRC.SDK3.Components.VRCMirrorReflection : miroir VRChat.
    public class VRCMirrorReflection : MonoBehaviour
    {
    }

    /// VRC.SDK3.Components.VRCSceneDescriptor : spawn et réglages du monde.
    public class VRCSceneDescriptor : MonoBehaviour
    {
        public Transform[] spawnPoints { get; set; }
        public float spawnRadius { get; set; }
        public VRCSceneDescriptorSpawnOrder spawnOrder { get; set; }
        public float respawnHeightY { get; set; }
        public bool ForbidUserPortals { get; set; }
    }

    /// Ordre des points de spawn du VRCSceneDescriptor.
    public enum VRCSceneDescriptorSpawnOrder
    {
        Sequential = 0,
        Random = 1,
        First = 2,
    }

    /// VRC.SDK3.Components.VRCAvatarPedestal : piédestal d'avatar.
    public class VRCAvatarPedestal : MonoBehaviour
    {
        public bool ChangeAvatarsOnUse { get; set; }
        public float scale { get; set; }
    }

    /// VRC.SDK3.Components.VRCPortalMarker : portail vers un autre monde.
    public class VRCPortalMarker : MonoBehaviour
    {
    }

    /// VRC.SDK3.Components.VRCUIShape : rend un Canvas interactif au laser.
    public class VRCUIShape : MonoBehaviour
    {
    }

    /// VRC.SDK3.Components.VRCBillboard : objet toujours face au joueur.
    public class VRCBillboard : MonoBehaviour
    {
    }

    /// VRC.SDK3.Components.VRCVelocityTracker : vélocité mesurée d'un objet.
    public class VRCVelocityTracker : MonoBehaviour
    {
        public Vector3 Velocity { get; }
        public Vector3 AngularVelocity { get; }
    }

    /// VRC.SDK3.Components.VRCEnablePersistence : persistance d'un PlayerObject.
    public class VRCEnablePersistence : MonoBehaviour
    {
    }

    /// VRC.SDK3.Components.VRCUrlInputField : saisie d'URL par le joueur.
    public class VRCUrlInputField : MonoBehaviour
    {
        public VRCUrl GetUrl() => default;
        public void SetUrl(VRCUrl url) { }
    }
}

namespace VRC.SDK3.Video.Components.Base
{
    /// VRC.SDK3.Video.Components.Base.BaseVRCVideoPlayer : base lecteur vidéo.
    public abstract class BaseVRCVideoPlayer : MonoBehaviour
    {
        public bool Loop { get; set; }
        public bool IsPlaying { get; }
        public bool IsReady { get; }
        public void LoadURL(VRCUrl url) { }
        public void PlayURL(VRCUrl url) { }
        public void Play() { }
        public void Pause() { }
        public void Stop() { }
        public float GetTime() => default;
        public void SetTime(float value) { }
        public float GetDuration() => default;
        public Texture GetVideoTexture() => default;
    }
}

namespace VRC.SDK3.Video.Components.AVPro
{
    /// VRC.SDK3.Video.Components.AVPro.VRCAVProVideoPlayer : lecteur AVPro.
    public class VRCAVProVideoPlayer : BaseVRCVideoPlayer
    {
    }
}

namespace VRC.SDK3.Image
{
    /// VRC.SDK3.Image.IVRCImageDownload : résultat de OnImageLoadSuccess/Error.
    public class IVRCImageDownload
    {
        public Texture2D Result { get; }
        public string Error { get; }
        public int ErrorCode { get; }
    }

    /// VRC.SDK3.Image.TextureInfo : réglages d'une image téléchargée.
    public class TextureInfo
    {
        public bool GenerateMipMaps { get; set; }
        public TextureWrapMode WrapModeU { get; set; }
        public TextureWrapMode WrapModeV { get; set; }
        public FilterMode FilterMode { get; set; }
        public int AnisoLevel { get; set; }
        public string MaterialProperty { get; set; }
    }

    /// VRC.SDK3.Image.VRCImageDownloader : télécharge une image distante.
    public class VRCImageDownloader
    {
        public VRCImageDownloader() { }
        public void DownloadImage(VRCUrl url, Material material, UdonBehaviour udonBehaviour, TextureInfo textureInfo = default) { }
        public void Dispose() { }
    }
}

namespace VRC.SDK3.StringLoading
{
    /// VRC.SDK3.StringLoading.IVRCStringDownload : résultat de OnStringLoadSuccess/Error.
    public class IVRCStringDownload
    {
        public string Result { get; }
        public string Error { get; }
        public int ErrorCode { get; }
    }

    /// VRC.SDK3.StringLoading.VRCStringDownloader : télécharge une chaîne distante.
    public static class VRCStringDownloader
    {
        public static void LoadUrl(VRCUrl url, UdonBehaviour udonBehaviour) { }
    }
}

namespace VRC.Dynamics
{
    /// VRC.Dynamics.ContactEnterInfo : contact Dynamics entrant.
    public class ContactEnterInfo
    {
        public Component sender { get; }
        public Component receiver { get; }
    }

    /// VRC.Dynamics.ContactExitInfo : contact Dynamics sortant.
    public class ContactExitInfo
    {
        public Component sender { get; }
        public Component receiver { get; }
    }
}

namespace VRC.SDK3.Persistence
{
    /// VRC.SDK3.Persistence.PlayerData.Info : une clé modifiée (OnPlayerDataUpdated).
    /// Alias imbriqué réel : PlayerData.Info.
    public class PlayerDataInfo
    {
        public string key { get; }
    }

    /// VRC.SDK3.Persistence.PlayerData : données persistées par joueur entre visites (activer la
    /// persistance dans le Scene Descriptor). Écrire seulement les données du joueur local.
    public static class PlayerData
    {
        public static bool HasKey(VRCPlayerApi player, string key) => default;
        public static bool GetBool(VRCPlayerApi player, string key) => default;
        public static void SetBool(string key, bool value) { }
        public static int GetInt(VRCPlayerApi player, string key) => default;
        public static void SetInt(string key, int value) { }
        public static float GetFloat(VRCPlayerApi player, string key) => default;
        public static void SetFloat(string key, float value) { }
        public static string GetString(VRCPlayerApi player, string key) => default;
        public static void SetString(string key, string value) { }
        public static Vector3 GetVector3(VRCPlayerApi player, string key) => default;
        public static void SetVector3(string key, Vector3 value) { }
        public static Quaternion GetQuaternion(VRCPlayerApi player, string key) => default;
        public static void SetQuaternion(string key, Quaternion value) { }
        public static Color GetColor(VRCPlayerApi player, string key) => default;
        public static void SetColor(string key, Color value) { }
    }
}

namespace VRC.SDK3.Data
{
    /// VRC.SDK3.Data.TokenType : type contenu dans un DataToken.
    public enum TokenType
    {
        Null = 0,
        Boolean = 1,
        SByte = 2,
        Byte = 3,
        Short = 4,
        UShort = 5,
        Int = 6,
        UInt = 7,
        Long = 8,
        ULong = 9,
        Float = 10,
        Double = 11,
        String = 12,
        DataList = 13,
        DataDictionary = 14,
        Reference = 15,
        Error = 16,
    }

    /// VRC.SDK3.Data.DataError : erreur portée par un DataToken.
    public enum DataError
    {
        None = 0,
        TypeMismatch = 1,
        TypeUnsupported = 2,
        ValueUnsupported = 3,
        KeyNotFound = 4,
        IndexOutOfRange = 5,
        DictionaryKeyNotFound = 6,
    }

    /// VRC.SDK3.Data.DataToken : une valeur (primitif, DataList, DataDictionary ou référence) dans
    /// un Data Container. En C# la conversion depuis un primitif est implicite ; dans le dialecte,
    /// new DataToken(valeur) ou passer le primitif directement aux méthodes Add / SetValue
    /// déclarées ci-dessous.
    public struct DataToken
    {
        public DataToken(object value = default) { }
        public TokenType TokenType { get; }
        public bool IsNull { get; }
        public bool IsReference { get; }
        public DataError Error { get; }
        public bool Boolean { get; }
        public sbyte SByte { get; }
        public byte Byte { get; }
        public short Short { get; }
        public ushort UShort { get; }
        public int Int { get; }
        public uint UInt { get; }
        public long Long { get; }
        public ulong ULong { get; }
        public float Float { get; }
        public double Double { get; }
        public string String { get; }
        public DataList DataList { get; }
        public DataDictionary DataDictionary { get; }
        public object Reference { get; }
        public DataToken DeepClone() => default;
        public string ToString() => default;
    }

    /// VRC.SDK3.Data.DataList : liste ordonnée de DataToken (équivalent List sans génériques, Udon
    /// ne les supporte pas). Non synchronisable directement : passer par VRCJson en chaîne
    /// [UdonSynced].
    public class DataList
    {
        public DataList() { }
        public int Count { get; }
        public int Capacity { get; set; }
        public DataToken this[int index] { get; set; }
        public void Add(DataToken token) { }
        public void Insert(int index, DataToken token) { }
        public bool Remove(DataToken token) => default;
        public void RemoveAt(int index) { }
        public void Clear() { }
        public bool Contains(DataToken token) => default;
        public int IndexOf(DataToken token, int startIndex = 0) => default;

        /// C# : out token ; ici le token est renvoyé (Error si absent).
        public bool TryGetValue(int index, out DataToken token, TokenType tokenType = TokenType.Error) => default;
        public DataList ShallowClone() => default;
        public DataList DeepClone() => default;
        public string ToString() => default;
    }

    /// VRC.SDK3.Data.DataDictionary : dictionnaire clé/valeur de DataToken. Pour VRCJson, seules
    /// les clés string sont sérialisables.
    public class DataDictionary
    {
        public DataDictionary() { }
        public int Count { get; }
        public DataToken this[string key] { get; set; }
        public void SetValue(DataToken key, DataToken value) { }

        /// C# : out token ; ici le token est renvoyé (Error si absent).
        public bool TryGetValue(DataToken key, out DataToken token, TokenType tokenType = TokenType.Error) => default;
        public bool Remove(DataToken key) => default;
        public void Clear() { }
        public bool ContainsKey(DataToken key) => default;
        public DataList GetKeys() => default;
        public DataList GetValues() => default;
        public DataDictionary ShallowClone() => default;
        public DataDictionary DeepClone() => default;
        public string ToString() => default;
    }

    /// VRC.SDK3.Data.JsonExportType : format de sortie VRCJson.
    public enum JsonExportType
    {
        Minify = 0,
        Beautify = 1,
    }

    /// VRC.SDK3.Data.VRCJson : conversion Data Containers <-> JSON. C# :
    /// TryDeserializeFromJson(json, out token) ; dans le dialecte, passer un DataToken en deuxième
    /// argument, il reçoit le résultat (ou le message d'erreur si la fonction renvoie false).
    public static class VRCJson
    {
        public static bool TryDeserializeFromJson(string json, out DataToken result) => default;
        public static bool TrySerializeToJson(DataToken token, JsonExportType exportType, out DataToken result) => default;
    }
}

namespace UnityEngine.Serialization
{
    /// [FormerlySerializedAs("ancienNom")] : renommage de champ sérialisé.
    public sealed class FormerlySerializedAsAttribute : Attribute
    {
        public FormerlySerializedAsAttribute(string oldName) { }
    }
}
