-- Le pseudo ne vit que dans le localStorage du navigateur de chacun :
-- purge de la valeur partagée héritée de l'ancien stockage serveur.
UPDATE workspace_state SET pseudo = '';
