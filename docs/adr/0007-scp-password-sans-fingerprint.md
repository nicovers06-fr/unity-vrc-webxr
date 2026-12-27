# ADR-0007 — Déploiement SCP par mot de passe, sans fingerprint ni clé SSH

Statut : accepté (choix explicite du propriétaire). Spec associée : [08 — CI/CD](../specs/08-ci-cd-alwaysdata.md).

## Contexte

Le déploiement alwaysdata devait être automatisé depuis GitHub Actions vers le dossier du site Node.js. Le propriétaire a demandé explicitement : `scp-action`, **mot de passe, pas de clé SSH, sans fingerprint**. L'hébergement est un compte alwaysdata personnel ; les secrets vivent dans GitHub Actions.

## Décision

Job de déploiement : `appleboy/scp-action` vers `ALWAYSDATA_HOST` / `ALWAYSDATA_USERNAME` / `ALWAYSDATA_PASSWORD`, port 22 en dur, cible `ALWAYSDATA_TARGET`, sans vérification d'empreinte d'hôte (fingerprint) et sans clé SSH. Déploiement verrouillé sur `main`, après tests et migration. Sept secrets au total, sans doublon (spec 08 §2).

## Conséquences

- Mise en route simple : aucun couple de clés à générer, installer et faire tourner ; le mot de passe du compte suffit.
- Risque assumé : sans fingerprint, la CI ne vérifie pas l'identité du serveur SSH (exposition théorique à un MITM sur le chemin runner → alwaysdata) ; le mot de passe transite vers l'hôte configuré. C'est le compromis choisi par le propriétaire pour son hébergement personnel, consigné ici pour être revu en connaissance de cause.
- Le bundle déployé contient le `.env` de production (permissions 600) : sa confidentialité dépend du compte alwaysdata et des secrets GitHub.

## Alternatives envisagées

- **Clé SSH dédiée + fingerprint épinglé** : plus sûr, écarté par le propriétaire au profit de la simplicité d'exploitation.
- **Déploiement manuel** : rejeté, contraire à l'automatisation demandée (push → production).
- **Git pull sur le serveur** : rejeté, le bundle buildé et le `.env` généré doivent arriver tels quels.
