// Connexion à Supabase (même clé publique que les autres pages)
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const zoneMessage = document.getElementById('message-document');
const zoneDocument = document.getElementById('zone-document');
const zoneActions = document.getElementById('actions-document');
const enteteDoc = document.getElementById('doc-entete');
const clientDoc = document.getElementById('doc-client');
const tableLignes = document.getElementById('doc-lignes');
const paiementsDoc = document.getElementById('doc-paiements');
const piedDoc = document.getElementById('doc-pied');
const boutonImprimer = document.getElementById('btn-imprimer');
const lienWhatsApp = document.getElementById('lien-whatsapp-client');
const formPaiement = document.getElementById('form-paiement');
const champMontant = document.getElementById('montant-paiement');
const champMode = document.getElementById('mode-paiement');
const champDatePaiement = document.getElementById('date-paiement');

const PREFIXES = { devis: 'DEV', facture: 'FAC' };
const TITRES = { devis: 'DEVIS', facture: 'FACTURE' };
const LIBELLES_MODE = { especes: 'Espèces', mobile_money: 'Mobile money' };

// L'identifiant du document vient de l'adresse : document.html?id=...
const idDocument = new URLSearchParams(window.location.search).get('id');
const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ----- Petits outils -----

// Crée un élément avec son texte (textContent : jamais de HTML venant de la base)
function element(balise, texte = '', classe = '') {
    const el = document.createElement(balise);
    if (texte) {
        el.textContent = texte;
    }
    if (classe) {
        el.className = classe;
    }
    return el;
}

function montant(nombre) {
    return nombre.toLocaleString('fr-FR') + ' FCFA';
}

function dateFr(texteDate) {
    return new Date(texteDate + 'T00:00:00').toLocaleDateString('fr-FR');
}

function numeroDocument(type, numero) {
    return PREFIXES[type] + '-' + String(numero).padStart(4, '0');
}

function afficherMessage(texte, estErreur = false) {
    zoneMessage.textContent = texte;
    zoneMessage.className = estErreur ? 'message-erreur' : 'message-succes';
}

// P0001 = refus de nos propres fonctions SQL : leur message est écrit pour l'utilisateur
function messageErreur(error) {
    return error.code === 'P0001'
        ? error.message
        : 'Une erreur est survenue. Vérifiez votre connexion et réessayez.';
}

// ----- Affichage du document -----

function afficherDocument(doc, imprimerie) {
    const type = doc.type;
    const numero = numeroDocument(type, doc.numero);
    const lignes = doc.lignes_document ?? [];
    const paiements = doc.paiements ?? [];
    const client = doc.commandes ? doc.commandes.clients : null;
    const dejaPaye = paiements.reduce((somme, p) => somme + p.montant, 0);
    const reste = doc.montant_total - dejaPaye;

    // Le nom du fichier PDF proposé par le navigateur vient du titre de la page
    document.title = numero;

    // --- En-tête : imprimerie, puis titre du document ---
    enteteDoc.textContent = '';
    if (imprimerie) {
        // adresseLogo() vient de logo.js : nom de fichier simple ou adresse https, rien d'autre
        const adresse = adresseLogo(imprimerie.logo_url);
        if (adresse) {
            const logo = element('img', '', 'doc-logo');
            logo.src = adresse;
            logo.alt = 'Logo ' + imprimerie.nom_imprimerie;
            enteteDoc.append(logo);
        }
        enteteDoc.append(element('h1', imprimerie.nom_imprimerie));
        if (imprimerie.adresse) {
            enteteDoc.append(element('p', imprimerie.adresse));
        }
        enteteDoc.append(element('p', 'WhatsApp : ' + imprimerie.telephone_whatsapp));

        const mentions = [];
        if (imprimerie.niu) {
            mentions.push('NIU : ' + imprimerie.niu);
        }
        if (imprimerie.rccm) {
            mentions.push('RCCM : ' + imprimerie.rccm);
        }
        if (mentions.length > 0) {
            enteteDoc.append(element('p', mentions.join(' - ')));
        }
    }
    enteteDoc.append(element('h2', TITRES[type] + ' N° ' + numero));
    enteteDoc.append(element('p', "Date d'émission : " + dateFr(doc.date_emission)));
    if (doc.commandes) {
        enteteDoc.append(element('p', 'Commande : CMD-' + String(doc.commandes.numero).padStart(4, '0')));
    }

    // --- Client ---
    clientDoc.textContent = '';
    clientDoc.append(element('h3', 'Client'));
    clientDoc.append(element('p', client ? client.nom : 'Client inconnu'));
    if (client) {
        clientDoc.append(element('p', client.telephone_whatsapp));
    }

    // --- Lignes ---
    const corps = tableLignes.querySelector('tbody');
    const pied = tableLignes.querySelector('tfoot');
    corps.textContent = '';
    pied.textContent = '';

    lignes.forEach(ligne => {
        const tr = document.createElement('tr');
        let designation = ligne.designation;
        if (ligne.options_choisies) {
            designation += ' (' + ligne.options_choisies + ')';
        }
        tr.append(
            element('td', designation),
            element('td', String(ligne.quantite)),
            element('td', montant(ligne.prix_unitaire)),
            element('td', montant(ligne.total_ligne))
        );
        corps.append(tr);
    });

    const trTotal = document.createElement('tr');
    const celluleLibelle = element('th', 'Total');
    celluleLibelle.colSpan = 3;
    trTotal.append(celluleLibelle, element('td', montant(doc.montant_total)));
    pied.append(trTotal);

    // --- Paiements (factures seulement) ---
    paiementsDoc.textContent = '';
    if (type === 'facture') {
        paiementsDoc.append(element('h3', 'Paiements'));
        if (paiements.length === 0) {
            paiementsDoc.append(element('p', 'Aucun paiement enregistré.'));
        } else {
            const liste = document.createElement('ul');
            paiements.forEach(p => {
                liste.append(element('li',
                    dateFr(p.date_paiement) + ' - ' + (LIBELLES_MODE[p.mode] ?? p.mode) + ' : ' + montant(p.montant)));
            });
            paiementsDoc.append(liste);
        }
        paiementsDoc.append(element('p', 'Déjà payé : ' + montant(dejaPaye)));
        paiementsDoc.append(element('p',
            reste === 0 ? 'FACTURE ACQUITTÉE' : 'Reste à payer : ' + montant(reste),
            'doc-reste'));
    }

    // --- Conditions et pied de page ---
    piedDoc.textContent = '';
    if (imprimerie && imprimerie.conditions_paiement) {
        piedDoc.append(element('p', imprimerie.conditions_paiement));
    }
    if (imprimerie && imprimerie.pied_de_page) {
        piedDoc.append(element('p', imprimerie.pied_de_page));
    }

    // --- Actions (hors impression) ---
    const chiffres = client ? (client.telephone_whatsapp ?? '').replace(/\D/g, '') : '';
    if (chiffres.length >= 8) {
        let texte = 'Bonjour ' + client.nom + ', voici votre ' + (type === 'devis' ? 'devis ' : 'facture ')
            + numero + " d'un montant de " + montant(doc.montant_total) + '.';
        if (type === 'facture' && reste > 0) {
            texte += ' Reste à payer : ' + montant(reste) + '.';
        }
        lienWhatsApp.href = 'https://wa.me/' + chiffres + '?text=' + encodeURIComponent(texte);
        lienWhatsApp.hidden = false;
    } else {
        lienWhatsApp.hidden = true;
    }

    // Le formulaire de paiement n'apparaît que pour une facture pas encore soldée
    formPaiement.hidden = !(type === 'facture' && reste > 0);
    champMontant.max = String(reste);
    // Pas de date de paiement dans le futur (date du jour dans le fuseau de l'utilisateur)
    champDatePaiement.max = new Date().toLocaleDateString('en-CA');

    zoneDocument.hidden = false;
    zoneActions.hidden = false;
}

// ----- Chargement -----

async function chargerDocument(info = '') {
    if (!idDocument || !FORMAT_UUID.test(idDocument)) {
        afficherMessage('Document introuvable.', true);
        return;
    }

    // Il faut être connecté : sinon la base ne montre rien
    const { data: session } = await db.auth.getUser();
    if (!session || !session.user) {
        zoneMessage.className = 'message-erreur';
        zoneMessage.textContent = 'Connectez-vous pour voir ce document. ';
        const lien = element('a', 'Aller à la page de connexion');
        lien.href = 'gestion.html';
        zoneMessage.append(lien);
        return;
    }

    const [reponseDoc, reponseImprimerie] = await Promise.all([
        db.from('documents')
            .select('id, type, numero, statut, montant_total, date_emission, '
                + 'commandes(numero, clients(nom, telephone_whatsapp)), '
                + 'lignes_document(designation, options_choisies, quantite, prix_unitaire, total_ligne), '
                + 'paiements(montant, mode, date_paiement)')
            .eq('id', idDocument)
            .order('designation', { referencedTable: 'lignes_document' })
            .order('date_paiement', { referencedTable: 'paiements' })
            .maybeSingle(),
        db.from('parametres')
            .select('nom_imprimerie, telephone_whatsapp, adresse, logo_url, niu, rccm, conditions_paiement, pied_de_page')
            .maybeSingle()
    ]);

    if (reponseDoc.error) {
        console.error(reponseDoc.error);
        afficherMessage('Impossible de charger le document.', true);
        return;
    }
    if (!reponseDoc.data) {
        afficherMessage('Document introuvable.', true);
        return;
    }
    if (reponseImprimerie.error) {
        console.error(reponseImprimerie.error);
    }

    afficherDocument(reponseDoc.data, reponseImprimerie.data);

    if (info) {
        afficherMessage(info);
    } else {
        zoneMessage.textContent = '';
    }
}

// ----- Actions -----

boutonImprimer.addEventListener('click', () => window.print());

formPaiement.addEventListener('submit', async (event) => {
    event.preventDefault();

    const montantSaisi = parseInt(champMontant.value, 10);
    if (!Number.isInteger(montantSaisi) || montantSaisi <= 0) {
        afficherMessage('Montant invalide.', true);
        return;
    }

    const bouton = formPaiement.querySelector('button[type="submit"]');
    bouton.disabled = true;

    const { error } = await db.rpc('enregistrer_paiement', {
        p_document_id: idDocument,
        p_montant: montantSaisi,
        p_mode: champMode.value,
        p_date: champDatePaiement.value || null
    });

    bouton.disabled = false;

    if (error) {
        console.error(error);
        afficherMessage(messageErreur(error), true);
        return;
    }

    formPaiement.reset();
    await chargerDocument('Paiement enregistré.');
});

chargerDocument();