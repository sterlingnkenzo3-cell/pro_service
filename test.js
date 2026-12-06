// Connexion à Supabase (db, pas supabase : ce nom est pris par la bibliothèque)
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const conteneurCatalogue = document.getElementById('catalogue');
const formCommande = document.getElementById('form-commande');
const zoneMessage = document.getElementById('message');

// Produits chargés, retrouvables par leur id (pour recalculer les estimations)
const produitsParId = new Map();

// Infos de l'imprimerie (nom, numéro WhatsApp), lues dans la table parametres
let imprimerie = null;

// Zone du total estimé, créée juste sous le catalogue
const zoneTotal = document.createElement('p');
zoneTotal.id = 'total-estime';
zoneTotal.setAttribute('aria-live', 'polite');
conteneurCatalogue.after(zoneTotal);

// Texte du prix selon le mode de prix du produit
function textePrix(produit) {
    if (produit.mode_prix === 'fixe' && produit.prix_base !== null) {
        return produit.prix_base.toLocaleString('fr-FR') + ' FCFA';
    }
    if (produit.mode_prix === 'par_quantite') {
        return 'Prix selon la quantité';
    }
    return 'Sur devis';
}

// Afficher un message sous le formulaire
function afficherMessage(texte, estErreur = false) {
    zoneMessage.textContent = texte;
    zoneMessage.className = estErreur ? 'message-erreur' : 'message-succes';
}

// ----- Infos de l'imprimerie et lien WhatsApp -----

async function chargerImprimerie() {
    const { data, error } = await db
        .from('parametres')
        .select('nom_imprimerie, telephone_whatsapp')
        .maybeSingle();

    if (error) {
        console.error(error);
        return;
    }
    imprimerie = data;
}

// Adresse wa.me avec un message pré-rempli, ou null si on n'a pas le numéro
function lienWhatsApp(numeroCommande, nomClient) {
    if (!imprimerie) {
        return null;
    }
    // wa.me veut uniquement des chiffres : on retire le +, les espaces, etc.
    const chiffres = imprimerie.telephone_whatsapp.replace(/\D/g, '');
    if (chiffres.length < 8) {
        return null;
    }
    const texte = 'Bonjour, je viens de passer la commande ' + numeroCommande
        + ' sur votre site. Nom : ' + nomClient + '.';
    return 'https://wa.me/' + chiffres + '?text=' + encodeURIComponent(texte);
}

// Message de succès, avec le lien WhatsApp s'il est disponible
function afficherSucces(numeroCommande, nomClient) {
    zoneMessage.className = 'message-succes';
    zoneMessage.textContent = 'Commande ' + numeroCommande + ' envoyée. ';

    const url = lienWhatsApp(numeroCommande, nomClient);
    if (url) {
        const lien = document.createElement('a');
        lien.href = url;
        lien.target = '_blank';
        lien.rel = 'noopener noreferrer';
        lien.textContent = "Prévenir l'imprimerie sur WhatsApp";
        zoneMessage.append(lien);
    } else {
        zoneMessage.append('Nous vous contacterons sur WhatsApp.');
    }
}

// ----- Estimation du prix (même règle que passer_commande dans la base) -----

// Prix unitaire estimé, ou null si le prix n'est pas connu (sur devis...)
function prixUnitaireEstime(produit, quantite, supplement) {
    let prix = null;

    if (produit.mode_prix === 'fixe') {
        prix = produit.prix_base;
    } else if (produit.mode_prix === 'par_quantite') {
        const palier = (produit.paliers_prix ?? [])
            .filter(p => p.quantite_min <= quantite)
            .sort((a, b) => b.quantite_min - a.quantite_min)[0];
        prix = palier ? palier.prix_unitaire : null;
    }

    if (prix === null || prix === undefined) {
        return null;
    }
    return prix + supplement;
}

// Somme des suppléments des options choisies dans les menus de la carte
function supplementChoisi(carte, produit) {
    let total = 0;
    carte.querySelectorAll('.produit-option').forEach(menu => {
        const option = (produit.options_produit ?? []).find(o => o.id === menu.value);
        if (option) {
            total += option.supplement_prix;
        }
    });
    return total;
}

// Estimation d'une carte : null si la quantité est 0, sinon { quantite, prixUnitaire }
function estimerLigne(carte) {
    const produit = produitsParId.get(carte.dataset.id);
    const quantite = parseInt(carte.querySelector('.produit-quantite').value, 10);

    if (!produit || !Number.isInteger(quantite) || quantite <= 0) {
        return null;
    }
    const prixUnitaire = prixUnitaireEstime(produit, quantite, supplementChoisi(carte, produit));
    return { quantite, prixUnitaire };
}

// Met à jour l'estimation d'une carte, puis le total général
function mettreAJourEstimation(carte) {
    const zone = carte.querySelector('.produit-estimation');
    const ligne = estimerLigne(carte);

    if (ligne === null) {
        zone.textContent = '';
    } else if (ligne.prixUnitaire === null) {
        zone.textContent = "Prix confirmé par l'imprimerie";
    } else {
        zone.textContent = 'Estimation : '
            + (ligne.prixUnitaire * ligne.quantite).toLocaleString('fr-FR') + ' FCFA ('
            + ligne.prixUnitaire.toLocaleString('fr-FR') + " FCFA l'unité)";
    }

    mettreAJourTotal();
}

// Total estimé de toute la commande
function mettreAJourTotal() {
    let total = 0;
    let articlesSansPrix = 0;
    let articles = 0;

    document.querySelectorAll('.produit').forEach(carte => {
        const ligne = estimerLigne(carte);
        if (ligne === null) {
            return;
        }
        articles++;
        if (ligne.prixUnitaire === null) {
            articlesSansPrix++;
        } else {
            total += ligne.prixUnitaire * ligne.quantite;
        }
    });

    if (articles === 0) {
        zoneTotal.textContent = '';
        return;
    }

    let texte;
    if (total === 0) {
        texte = 'Total : sur devis';
    } else {
        texte = 'Total estimé : ' + total.toLocaleString('fr-FR') + ' FCFA';
        if (articlesSansPrix > 0) {
            texte += ' + ' + articlesSansPrix + ' article(s) sur devis';
        }
    }
    zoneTotal.textContent = texte + " (estimation, prix confirmé par l'imprimerie)";
}

// Un seul écouteur sur le conteneur : il attrape les changements de toutes les cartes
['input', 'change'].forEach(type => {
    conteneurCatalogue.addEventListener(type, (event) => {
        const carte = event.target.closest('.produit');
        if (carte) {
            mettreAJourEstimation(carte);
        }
    });
});

// ----- Affichage du catalogue -----

// Créer les menus d'options d'un produit (un menu par groupe : Papier, Format...)
function creerBlocOptions(produit) {
    const bloc = document.createElement('div');
    bloc.className = 'produit-options';

    // Regroupement des options par groupe
    const groupes = {};
    (produit.options_produit ?? []).forEach(option => {
        if (!groupes[option.groupe]) {
            groupes[option.groupe] = [];
        }
        groupes[option.groupe].push(option);
    });

    Object.entries(groupes).forEach(([nomGroupe, options], index) => {
        // La moins chère en premier : c'est le choix par défaut
        options.sort((a, b) => a.supplement_prix - b.supplement_prix);

        const menu = document.createElement('select');
        menu.className = 'produit-option';
        menu.id = 'opt-' + produit.id + '-' + index;

        options.forEach(option => {
            const choix = document.createElement('option');
            choix.value = option.id;
            choix.textContent = option.supplement_prix > 0
                ? option.libelle + ' (+' + option.supplement_prix.toLocaleString('fr-FR') + ' FCFA)'
                : option.libelle;
            menu.append(choix);
        });

        const label = document.createElement('label');
        label.htmlFor = menu.id;
        label.textContent = nomGroupe + ' ';

        bloc.append(label, menu);
    });

    return bloc;
}

// Charger les produits (avec options et paliers) et les afficher dans #catalogue
async function chargerCatalogue() {
    const { data, error } = await db
        .from('produits')
        .select('id, nom, description, mode_prix, prix_base, options_produit(id, groupe, libelle, supplement_prix), paliers_prix(quantite_min, prix_unitaire)')
        .order('nom');

    if (error) {
        console.error(error);
        conteneurCatalogue.textContent = 'Impossible de charger le catalogue.';
        return;
    }

    if (data.length === 0) {
        conteneurCatalogue.textContent = 'Aucun produit disponible pour le moment.';
        return;
    }

    conteneurCatalogue.textContent = '';

    data.forEach(produit => {
        produitsParId.set(produit.id, produit);

        const carte = document.createElement('div');
        carte.className = 'produit';
        carte.dataset.id = produit.id;

        const nom = document.createElement('h3');
        nom.className = 'produit-nom';
        nom.textContent = produit.nom;

        const description = document.createElement('p');
        description.className = 'produit-description';
        description.textContent = produit.description ?? '';

        const prix = document.createElement('p');
        prix.className = 'produit-prix';
        prix.textContent = textePrix(produit);

        const blocOptions = creerBlocOptions(produit);

        const champQuantite = document.createElement('input');
        champQuantite.type = 'number';
        champQuantite.className = 'produit-quantite';
        champQuantite.id = 'qte-' + produit.id;
        champQuantite.min = '0';
        champQuantite.max = '100000';
        champQuantite.step = '1';
        champQuantite.value = '0';

        const labelQuantite = document.createElement('label');
        labelQuantite.htmlFor = champQuantite.id;
        labelQuantite.textContent = 'Quantité ';

        const estimation = document.createElement('p');
        estimation.className = 'produit-estimation';

        carte.append(nom, description, prix, blocOptions, labelQuantite, champQuantite, estimation);
        conteneurCatalogue.append(carte);
    });
}

chargerImprimerie();
chargerCatalogue();

// ----- Envoi du formulaire de commande -----
formCommande.addEventListener('submit', async (event) => {
    // Empêche le rechargement de la page
    event.preventDefault();

    // Lecture des champs du client
    const nom = document.getElementById('nom').value.trim();
    const telephone = document.getElementById('telephone').value.trim();
    const note = document.getElementById('note').value.trim();
    const dateSouhaitee = document.getElementById('date-souhaitee').value;

    // Construction des lignes : seulement les produits dont la quantité est > 0
    const lignes = [];
    document.querySelectorAll('.produit').forEach(carte => {
        const quantite = parseInt(carte.querySelector('.produit-quantite').value, 10);
        if (Number.isInteger(quantite) && quantite > 0) {
            // Les id des options choisies dans les menus de ce produit
            const options = Array.from(carte.querySelectorAll('.produit-option'))
                .map(menu => menu.value);
            lignes.push({ produit_id: carte.dataset.id, quantite: quantite, options: options });
        }
    });

    if (lignes.length === 0) {
        afficherMessage('Choisissez au moins un produit (quantité supérieure à 0).', true);
        return;
    }

    // Évite le double envoi
    const bouton = formCommande.querySelector('button[type="submit"]');
    bouton.disabled = true;
    afficherMessage('Envoi en cours...');

    const { data, error } = await db.rpc('passer_commande', {
        p_nom: nom,
        p_telephone: telephone,
        p_note: note || null,
        p_date_souhaitee: dateSouhaitee || null,
        p_lignes: lignes
    });

    bouton.disabled = false;

    if (error) {
        console.error(error);
        if (error.code === 'P0001') {
            afficherMessage(error.message, true);
        } else {
            afficherMessage('Une erreur est survenue. Vérifiez votre connexion et réessayez.', true);
        }
        return;
    }

    const numero = 'CMD-' + String(data.numero).padStart(4, '0');
    afficherSucces(numero, nom);

    // Remise à zéro du formulaire, des quantités et des menus (hors du <form>)
    formCommande.reset();
    document.querySelectorAll('.produit-quantite').forEach(champ => {
        champ.value = '0';
    });
    document.querySelectorAll('.produit-option').forEach(menu => {
        menu.selectedIndex = 0;
    });
    // Changer une valeur par le code ne déclenche pas d'événement : on met à jour à la main
    document.querySelectorAll('.produit').forEach(mettreAJourEstimation);
});