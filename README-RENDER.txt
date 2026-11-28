# KAY-STORE — déploiement Render

## Structure
- `public/index.html` : boutique
- `public/admin.html` : administration
- `fonctions/api.mjs` : API existante, conservée
- `server.mjs` : petit serveur Node qui sert les pages et transmet `/api/*` à l'API
- `package.json` : dépendances et commande de démarrage

## Paramètres Render
Créer un **Web Service** depuis le dépôt GitHub qui contient ces fichiers.
- Runtime : Node
- Build Command : `npm install`
- Start Command : `npm start`
- Health Check Path : `/healthz` (facultatif)

Le service utilise le port fourni par Render (`PORT`).

## Variables d'environnement
À ajouter dans Render > Environment (ne jamais les publier dans GitHub) :

### Obligatoires
- `DATABASE_URL` : chaîne de connexion PostgreSQL Neon
- `ADMIN_EMAIL` : adresse e-mail de l'administrateur
- `ADMIN_PASSWORD` : mot de passe administrateur fort
- `SITE_URL` : URL publique du site, sans chemin (ex. URL Render puis domaine final)

### Facultatives selon les fonctions activées
- `RETURN_WINDOW_DAYS`
- `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `MAIL_FROM`
- `RESEND_API_KEY`
- `INVOICE_COMPANY_NAME`, `INVOICE_ADDRESS`, `INVOICE_PHONE`, `INVOICE_EMAIL`, `INVOICE_LEGAL`

### Paiements Mobile Money
Ne renseigner que les identifiants obtenus auprès du prestataire concerné. Les variables sont spécifiques à SASPAY, Airtel Money, M-Pesa ou Orange Money. Ne jamais mettre ces secrets dans le code ou dans le dépôt GitHub. Les paiements restent désactivés tant que la configuration exigée par le prestataire n'est pas complète.

## Important
- Le code API d'origine est conservé sans réécriture métier.
- Le serveur ajoute seulement l'adaptateur HTTP nécessaire pour Render.
- La première requête API peut lancer les migrations de schéma prévues par le code API. Elles sont conçues pour ajouter les éléments manquants ; ne pas utiliser une base de production sans sauvegarde préalable.
- Vérifier les URL de retour/webhooks de paiement après le déploiement.
- Ne jamais partager `DATABASE_URL`, mots de passe ou clés API dans une capture d'écran.
