// Logo de l'imprimerie : adresse lue dans la table parametres (colonne logo_url).
// Cette page doit charger config.js avant ce fichier.

// Adresse acceptée : un nom de fichier simple du dossier du site (logo.png)
// ou une adresse https. Tout le reste est refusé.
function adresseLogo(valeur) {
    if (typeof valeur !== 'string') {
        return null;
    }
    const texte = valeur.trim();
    if (/^[a-z0-9_-]+\.(png|jpe?g|webp|svg)$/i.test(texte)) {
        return texte;
    }
    if (/^https:\/\/\S+$/i.test(texte)) {
        return texte;
    }
    return null;
}

// Affiche le logo dans <img id="logo-site"> s'il existe dans la page
async function afficherLogoSite() {
    const image = document.getElementById('logo-site');
    if (!image) {
        return;
    }
    if (typeof SUPABASE_URL === 'undefined' || typeof SUPABASE_KEY === 'undefined') {
        console.error('logo.js doit être chargé APRÈS config.js dans la page.');
        return;
    }

    try {
        // La table parametres est lisible par tout le monde : la clé publique suffit
        const reponse = await fetch(
            SUPABASE_URL + '/rest/v1/parametres?select=nom_imprimerie,logo_url&limit=1',
            { headers: { apikey: SUPABASE_KEY } }
        );
        if (!reponse.ok) {
            return;
        }

        const lignes = await reponse.json();
        const parametres = lignes[0];
        const adresse = parametres ? adresseLogo(parametres.logo_url) : null;
        if (!adresse) {
            return;
        }

        // Si le fichier est introuvable, on cache l'image au lieu d'afficher une icône cassée
        image.onerror = () => { image.hidden = true; };
        image.src = adresse;
        image.alt = 'Logo ' + parametres.nom_imprimerie;
        image.hidden = false;
    } catch (erreur) {
        console.error(erreur);
    }
}

afficherLogoSite();