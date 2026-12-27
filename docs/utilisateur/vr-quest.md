# VR sur Quest

L'éditeur fonctionne en **VR immersive (WebXR)** : tu entres dans ta map avec ton casque Quest, les deux manettes à la main, et tu édites de l'intérieur. Tes modifications sont les mêmes qu'en bureau : Inspector, Undo et synchronisation multi suivent.

## Entrer en VR, pas à pas

1. Ouvre l'éditeur **en pleine page dans le navigateur du casque** (par exemple l'adresse de production). C'est indispensable : dans une fenêtre intégrée (iframe) sans permission WebXR, le navigateur bloque la VR immersive — l'éditeur te l'explique alors en clair, avec la marche à suivre, et l'erreur brute du navigateur reste visible dans la Console.
2. Si tu édites à plusieurs, rejoins d'abord ta room avec son code.
3. Clique sur **Entrer en VR** (barre d'outils, ou menu Window > Entrer en VR). La session immersive démarre, ton rig est placé au **spawn du VRCWorld** de la map, et l'aide des contrôles s'affiche dans le casque.
4. Pour sortir, utilise le bouton système du casque comme d'habitude : la caméra bureau est restaurée là où tu l'avais laissée.

Si le navigateur ou l'appareil ne supporte pas WebXR immersive-vr, un message te le dit et l'éditeur reste pleinement utilisable en bureau. Le HTTPS est requis par WebXR : l'adresse de production et toute instance auto-hébergée derrière HTTPS conviennent.

## Les contrôles des manettes

Les deux manettes sont visibles (gauche cyan, droite orange), chacune avec un **rayon de pointage** et un point d'impact sur l'objet visé.

| Contrôle | Action |
| --- | --- |
| **Gâchette** | Sélectionner l'objet pointé (pointer le vide = désélectionner) |
| **Grip maintenu** | Saisir l'objet pointé et le déplacer avec la main ; relâcher pour poser |
| **Stick gauche** | Se déplacer dans la map, selon la direction du regard |
| **Stick droit ← →** | Rotation crantée de 30° (snap turn) |
| **Stick droit ↑ ↓** | Monter / descendre |
| **A / X** | Dupliquer la sélection, ou créer un cube devant soi si rien n'est sélectionné |
| **B / Y** | Supprimer la sélection |
| **Clic stick gauche** | Undo |
| **Clic stick droit** | Afficher / masquer l'aide dans le casque |

L'aide affichée au démarrage de la session se masque aussi en tirant la gâchette sur le panneau. La même aide est dans **Help > Raccourcis Unity** en bureau.

## Éditer en VR, concrètement

- **Sélectionner** à la gâchette synchronise la Hierarchy et l'Inspector bureau : un collègue en bureau voit ce que tu sélectionnes, et tu peux affiner les valeurs numériques à la souris après coup.
- **Saisir au grip** déplace l'objet en suivant ta main, en conservant l'écart initial entre ta main et l'objet (pas de saut). Le déplacement compte pour une étape d'Undo, et est diffusé en multi comme une édition bureau.
- **Dupliquer / créer / supprimer** aux boutons A/X et B/Y : le cube créé apparaît devant toi, sélectionné, prêt à saisir.
- En multi, ta présence suit ta **vraie tête** : les autres voient ton avatar bouger comme toi, et le vocal P2P continue de fonctionner dans le casque.

## Limites actuelles en VR

- Pas de gizmo bureau dans le casque : la transformation fine (rotation et échelle précises, valeurs numériques) se fait en bureau, dans l'Inspector. En VR, tu places et déplaces.
- Pas de clavier virtuel intégré : renommer, écrire des scripts et saisir des codes se fait en bureau avant d'entrer en VR.
- La session VR suppose un casque et un navigateur compatibles WebXR ; les contrôleurs suivent le mapping standard Quest (gâchette, grip, sticks, A/X, B/Y).

## Dépannage rapide

- **« La VR immersive est bloquée dans cette fenêtre »** : tu es dans une fenêtre intégrée sans permission WebXR. Ouvre l'éditeur en pleine page dans le navigateur du casque, rejoins ta room, puis Entrer en VR.
- **Aucun contrôle une fois en VR** : vérifie que les manettes sont éveillées et suivies par le casque ; sors de la session et rentre. Les rayons doivent être visibles dès le démarrage.
- **Je suis placé au mauvais endroit** : le rig démarre au spawn du VRCWorld ; déplace-toi au stick gauche, monte/descends au stick droit.
- Plus de cas dans [Dépannage](depannage.md).
