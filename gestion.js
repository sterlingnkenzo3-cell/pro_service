// Connexion à Supabase (même clé publique que la page client)
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const sectionConnexion = document.getElementById('section-connexion');
const sectionGestion = document.getElementById('section-gestion');
const formConnexion = document.getElementById('form-connexion');
const messageConnexion = document.getElementById('message-connexion');
const boutonDeconnexion = document.getElementById('btn-deconnexion');
const listeCommandes = document.getElementById('liste-commandes');

// Bouton « Actualiser » et zone de résumé, créés ici et rangés au-dessus de la liste
const boutonActualiser = document.createElement('button');
boutonActualiser.type = 'button';
boutonActualiser.textContent = 'Actualiser';
boutonActualiser.className = 'secondaire';
const resume = document.createElement('p');
resume.id = 'resume-commandes';
resume.setAttribute('aria-live', 'polite');
listeCommandes.before(boutonActualiser, resume);

const LIBELLES_STATUT = {
    nouvelle: 'Nouvelle',
    confirmee: 'Confirmée',
    en_production: 'En production',
    prete: 'Prête',
    livree: 'Livrée',
    annulee: 'Annulée'
};

const LIBELLES_TYPE = { devis: 'Devis', facture: 'Facture' };
const PREFIXES_DOCUMENT = { devis: 'DEV', facture: 'FAC' };
const LIBELLES_STATUT_DOCUMENT = {
    brouillon: 'brouillon',
    envoye: 'émis',
    accepte: 'accepté',
    paye: 'payée'
};

// Message lisible pour une erreur : P0001 = refus de nos propres fonctions SQL
function messageErreur(error) {
    return error.code === 'P0001'
        ? error.message
        : 'Une erreur est survenue. Vérifiez votre connexion et réessayez.';
}

// ----- Affichage : la connexion seule, ou la gestion seule -----
function afficherConnexion(texte = '') {
    sectionConnexion.hidden = false;
    sectionGestion.hidden = true;
    boutonDeconnexion.hidden = true;
    messageConnexion.textContent = texte;
    // Plus aucune donnée dans la page une fois déconnecté
    listeCommandes.textContent = '';
    resume.textContent = '';
}

function afficherGestion() {
    sectionConnexion.hidden = true;
    sectionGestion.hidden = false;
    boutonDeconnexion.hidden = false;
}

// ----- Liste des commandes -----

function formaterDate(texteDate) {
    return new Date(texteDate).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
}

function formaterMontant(nombre) {
    return nombre.toLocaleString('fr-FR') + ' FCFA';
}

function numeroDocument(type, numero) {
    return PREFIXES_DOCUMENT[type] + '-' + String(numero).padStart(4, '0');
}

// Lien WhatsApp vers le client (wa.me veut seulement des chiffres)
function lienClient(telephone) {
    const chiffres = (telephone ?? '').replace(/\D/g, '');
    return chiffres.length >= 8 ? 'https://wa.me/' + chiffres : null;
}

// Petit formulaire pour fixer le prix unitaire d'une ligne sur devis
function creerFormPrix(ligne) {
    const form = document.createElement('form');
    form.className = 'form-prix';
    form.dataset.ligneId = ligne.id;

    const champ = document.createElement('input');
    champ.type = 'number';
    champ.className = 'champ-prix';
    champ.id = 'prix-' + ligne.id;
    champ.min = '0';
    champ.max = '100000000';
    champ.step = '1';
    champ.required = true;

    const label = document.createElement('label');
    label.htmlFor = champ.id;
    label.textContent = ' Prix unitaire (FCFA) : ';

    const bouton = document.createElement('button');
    bouton.type = 'submit';
    bouton.textContent = 'Fixer le prix';

    form.append(label, champ, bouton);
    return form;
}

// Devis et facture d'une commande : lien s'il existe, bouton pour le créer sinon
function creerBlocDocuments(commande, toutEstChiffre) {
    const bloc = document.createElement('div');
    bloc.className = 'commande-documents';
    const documentsCommande = commande.documents ?? [];

    ['devis', 'facture'].forEach(type => {
        const ligne = document.createElement('p');
        const existant = documentsCommande.find(d => d.type === type);

        if (existant) {
            const lien = document.createElement('a');
            lien.href = 'document.html?id=' + encodeURIComponent(existant.id);
            lien.target = '_blank';
            lien.rel = 'noopener noreferrer';
            lien.textContent = numeroDocument(type, existant.numero);
            ligne.append(
                LIBELLES_TYPE[type] + ' : ',
                lien,
                ' (' + (LIBELLES_STATUT_DOCUMENT[existant.statut] ?? existant.statut) + ')'
            );
        } else {
            const bouton = document.createElement('button');
            bouton.type = 'button';
            bouton.className = 'btn-creer-document';
            bouton.dataset.commandeId = commande.id;
            bouton.dataset.type = type;
            bouton.textContent = type === 'facture' ? 'Créer la facture' : 'Créer le devis';
            bouton.disabled = !toutEstChiffre || commande.statut === 'annulee';
            ligne.append(bouton);
        }

        bloc.append(ligne);
    });

    if (!toutEstChiffre) {
        const aide = document.createElement('p');
        aide.className = 'commande-aide';
        aide.textContent = "Fixez d'abord le prix de toutes les lignes pour créer un devis ou une facture.";
        bloc.append(aide);
    }

    return bloc;
}

function creerCarteCommande(commande) {
    const carte = document.createElement('article');
    // La classe statut-xxx donne la couleur de la bordure (voir style.css)
    carte.className = 'commande statut-' + commande.statut;
    carte.dataset.id = commande.id;

    // En-tête : numéro, statut, date
    const entete = document.createElement('h3');
    const numeroCommande = document.createElement('span');
    numeroCommande.className = 'commande-numero';
    numeroCommande.textContent = 'CMD-' + String(commande.numero).padStart(4, '0');
    const badgeStatut = document.createElement('span');
    badgeStatut.className = 'badge-statut';
    badgeStatut.textContent = LIBELLES_STATUT[commande.statut] ?? commande.statut;
    const dateCommande = document.createElement('span');
    dateCommande.className = 'commande-date';
    dateCommande.textContent = formaterDate(commande.created_at);
    entete.append(numeroCommande, badgeStatut, dateCommande);

    // Client
    const client = document.createElement('p');
    client.className = 'commande-client';
    const nomClient = commande.clients ? commande.clients.nom : 'Client inconnu';
    client.append('Client : ' + nomClient + ' ');
    const url = commande.clients ? lienClient(commande.clients.telephone_whatsapp) : null;
    if (url) {
        const lien = document.createElement('a');
        lien.href = url;
        lien.target = '_blank';
        lien.rel = 'noopener noreferrer';
        lien.textContent = commande.clients.telephone_whatsapp;
        client.append(lien);
    }

    // Menu de statut
    const blocStatut = document.createElement('p');
    blocStatut.className = 'commande-statut';
    const selectStatut = document.createElement('select');
    selectStatut.className = 'select-statut';
    selectStatut.id = 'statut-' + commande.id;
    selectStatut.dataset.commandeId = commande.id;
    selectStatut.dataset.precedent = commande.statut;
    Object.entries(LIBELLES_STATUT).forEach(([valeur, libelle]) => {
        const option = document.createElement('option');
        option.value = valeur;
        option.textContent = libelle;
        selectStatut.append(option);
    });
    selectStatut.value = commande.statut;
    const labelStatut = document.createElement('label');
    labelStatut.htmlFor = selectStatut.id;
    labelStatut.textContent = 'Statut : ';
    blocStatut.append(labelStatut, selectStatut);

    // Lignes
    const lignes = commande.lignes_commande ?? [];
    const liste = document.createElement('ul');
    let nbSansPrix = 0;
    lignes.forEach(ligne => {
        const item = document.createElement('li');
        let texte = ligne.quantite + ' x ' + ligne.designation;
        if (ligne.options_choisies) {
            texte += ' (' + ligne.options_choisies + ')';
        }
        if (ligne.total_ligne === null) {
            nbSansPrix++;
            item.textContent = texte + ' : prix à fixer';
            item.append(creerFormPrix(ligne));
        } else {
            item.textContent = texte + ' : ' + formaterMontant(ligne.total_ligne);
        }
        liste.append(item);
    });

    // Total
    const total = document.createElement('p');
    total.className = 'commande-total';
    if (lignes.length > 0 && nbSansPrix === lignes.length) {
        total.textContent = 'Total : à chiffrer';
    } else if (nbSansPrix > 0) {
        total.textContent = 'Total : ' + formaterMontant(commande.total)
            + ' + ' + nbSansPrix + ' article(s) à chiffrer';
    } else {
        total.textContent = 'Total : ' + formaterMontant(commande.total);
    }

    // Devis et facture
    const toutEstChiffre = lignes.length > 0 && nbSansPrix === 0;
    const blocDocuments = creerBlocDocuments(commande, toutEstChiffre);

    carte.append(entete, client, blocStatut, liste, total, blocDocuments);

    // Note et date souhaitée, si le client en a renseigné
    if (commande.note_client) {
        const note = document.createElement('p');
        note.textContent = 'Note : ' + commande.note_client;
        carte.append(note);
    }
    if (commande.date_souhaitee) {
        const dateSouhaitee = document.createElement('p');
        dateSouhaitee.textContent = 'Date souhaitée : '
            + new Date(commande.date_souhaitee + 'T00:00:00').toLocaleDateString('fr-FR');
        carte.append(dateSouhaitee);
    }

    return carte;
}

async function chargerCommandes(info = '') {
    resume.textContent = 'Chargement...';

    const { data, error } = await db
        .from('commandes')
        .select('id, numero, statut, source, note_client, date_souhaitee, total, created_at, '
            + 'clients(nom, telephone_whatsapp), '
            + 'lignes_commande(id, designation, options_choisies, quantite, prix_unitaire, total_ligne), '
            + 'documents(id, type, numero, statut, montant_total)')
        .order('created_at', { ascending: false })
        .limit(50);

    if (error) {
        console.error(error);
        resume.textContent = 'Impossible de charger les commandes.';
        return;
    }

    listeCommandes.textContent = '';

    if (data.length === 0) {
        resume.textContent = 'Aucune commande pour le moment.';
        return;
    }

    const nouvelles = data.filter(c => c.statut === 'nouvelle').length;
    resume.textContent = data.length + ' commande(s) affichée(s), dont ' + nouvelles + ' nouvelle(s).'
        + (info ? ' ' + info : '');

    data.forEach(commande => listeCommandes.append(creerCarteCommande(commande)));
}

boutonActualiser.addEventListener('click', () => chargerCommandes());

// Changement de statut (un seul écouteur pour toutes les cartes)
listeCommandes.addEventListener('change', async (event) => {
    const select = event.target.closest('.select-statut');
    if (!select) {
        return;
    }

    select.disabled = true;
    const { error } = await db.rpc('changer_statut', {
        p_commande_id: select.dataset.commandeId,
        p_statut: select.value
    });

    if (error) {
        console.error(error);
        select.disabled = false;
        select.value = select.dataset.precedent;
        resume.textContent = messageErreur(error);
        return;
    }

    await chargerCommandes('Statut mis à jour.');
});

// Prix d'une ligne sur devis (même principe)
listeCommandes.addEventListener('submit', async (event) => {
    const form = event.target.closest('.form-prix');
    if (!form) {
        return;
    }
    event.preventDefault();

    const prix = parseInt(form.querySelector('.champ-prix').value, 10);
    if (!Number.isInteger(prix) || prix < 0) {
        resume.textContent = 'Prix invalide.';
        return;
    }

    const bouton = form.querySelector('button');
    bouton.disabled = true;

    const { error } = await db.rpc('fixer_prix_ligne', {
        p_ligne_id: form.dataset.ligneId,
        p_prix: prix
    });

    if (error) {
        console.error(error);
        bouton.disabled = false;
        resume.textContent = messageErreur(error);
        return;
    }

    await chargerCommandes('Prix enregistré.');
});

// Création d'un devis ou d'une facture
listeCommandes.addEventListener('click', async (event) => {
    const bouton = event.target.closest('.btn-creer-document');
    if (!bouton) {
        return;
    }

    bouton.disabled = true;
    const { data, error } = await db.rpc('creer_document', {
        p_commande_id: bouton.dataset.commandeId,
        p_type: bouton.dataset.type
    });

    if (error) {
        console.error(error);
        bouton.disabled = false;
        resume.textContent = messageErreur(error);
        return;
    }

    await chargerCommandes(LIBELLES_TYPE[data.type] + ' ' + numeroDocument(data.type, data.numero) + ' créé.');
});

// ----- Session -----

// Vérifie la session puis le profil, et affiche le bon écran
async function ouvrirSession() {
    const { data, error } = await db.auth.getUser();
    if (error || !data.user) {
        afficherConnexion();
        return;
    }

    const { data: profil, error: erreurProfil } = await db
        .from('profils')
        .select('nom, role')
        .eq('id', data.user.id)
        .maybeSingle();

    if (erreurProfil || !profil) {
        await db.auth.signOut();
        afficherConnexion("Ce compte n'a pas accès à la gestion.");
        return;
    }

    afficherGestion();
    chargerCommandes();
}

// Connexion
formConnexion.addEventListener('submit', async (event) => {
    event.preventDefault();

    const email = document.getElementById('email').value.trim();
    const motDePasse = document.getElementById('mot-de-passe').value; // pas de trim sur un mot de passe

    const bouton = formConnexion.querySelector('button[type="submit"]');
    bouton.disabled = true;
    messageConnexion.textContent = 'Connexion...';

    const { error } = await db.auth.signInWithPassword({ email: email, password: motDePasse });

    bouton.disabled = false;

    if (error) {
        console.error(error);
        if (error.status === 429) {
            messageConnexion.textContent = "Trop d'essais, réessayez dans quelques minutes.";
        } else {
            // Même message pour un email inconnu et un mauvais mot de passe
            messageConnexion.textContent = 'Email ou mot de passe incorrect.';
        }
        return;
    }

    formConnexion.reset();
    await ouvrirSession();
});

// Déconnexion
boutonDeconnexion.addEventListener('click', async () => {
    await db.auth.signOut();
    afficherConnexion('Vous êtes déconnecté.');
});

// Au chargement : y a-t-il déjà une session ?
ouvrirSession();