-- pro_service : schéma complet (PostgreSQL / Supabase)
-- À lancer dans Supabase > SQL Editor.
-- Le script peut être relancé : les tables ne sont pas recréées et
-- les policies sont supprimées puis recréées.

-- CHAPITRE 1 : COMPTES ET RÉGLAGES

create table if not exists profils (
    id uuid primary key references auth.users(id) on delete cascade,
    nom text not null,
    role text not null check (role in ('proprietaire', 'employe')),
    created_at timestamptz not null default now()
);

-- Une seule ligne possible (id = 1) : les infos de l'imprimerie
create table if not exists parametres (
    id int primary key default 1 check (id = 1),
    nom_imprimerie text not null,
    telephone_whatsapp text not null,
    adresse text,
    logo_url text
);


-- =====================================================================
-- CHAPITRE 2 : CATALOGUE
-- =====================================================================

create table if not exists categories (
    id uuid primary key default gen_random_uuid(),
    nom text not null unique,
    ordre int not null default 0,
    actif boolean not null default true
);

create table if not exists produits (
    id uuid primary key default gen_random_uuid(),
    categorie_id uuid references categories(id),
    nom text not null,
    description text,
    image_url text,
    mode_prix text not null check (mode_prix in ('fixe', 'par_quantite', 'sur_devis')),
    prix_base int check (prix_base >= 0),
    actif boolean not null default true,
    created_at timestamptz not null default now()
);

create table if not exists options_produit (
    id uuid primary key default gen_random_uuid(),
    produit_id uuid not null references produits(id) on delete cascade,
    groupe text not null,
    libelle text not null,
    supplement_prix int not null default 0,
    unique (produit_id, groupe, libelle)
);

create table if not exists paliers_prix (
    id uuid primary key default gen_random_uuid(),
    produit_id uuid not null references produits(id) on delete cascade,
    quantite_min int not null check (quantite_min > 0),
    prix_unitaire int not null check (prix_unitaire >= 0),
    unique (produit_id, quantite_min)
);


-- =====================================================================
-- CHAPITRE 3 : CLIENTS ET COMMANDES
-- =====================================================================

create table if not exists clients (
    id uuid primary key default gen_random_uuid(),
    nom text not null,
    telephone_whatsapp text not null unique,
    email text,
    created_at timestamptz not null default now()
);

create table if not exists commandes (
    id uuid primary key default gen_random_uuid(),
    client_id uuid not null references clients(id),
    numero int generated always as identity unique,
    statut text not null default 'nouvelle'
        check (statut in ('nouvelle', 'confirmee', 'en_production', 'prete', 'livree', 'annulee')),
    source text not null default 'site' check (source in ('site', 'manuelle')),
    note_client text,
    date_souhaitee date,
    total int not null default 0 check (total >= 0),
    created_at timestamptz not null default now()
);

-- designation et prix sont recopiés : un changement de prix ne touche pas
-- les anciennes commandes. prix_unitaire peut être vide (produit sur devis).
create table if not exists lignes_commande (
    id uuid primary key default gen_random_uuid(),
    commande_id uuid not null references commandes(id) on delete cascade,
    produit_id uuid references produits(id) on delete set null,
    designation text not null,
    options_choisies text,
    quantite int not null check (quantite > 0),
    prix_unitaire int check (prix_unitaire >= 0),
    total_ligne int check (total_ligne >= 0)
);


-- =====================================================================
-- CHAPITRE 4 : DEVIS, FACTURES, PAIEMENTS
-- =====================================================================

create table if not exists documents (
    id uuid primary key default gen_random_uuid(),
    commande_id uuid not null references commandes(id),
    type text not null check (type in ('devis', 'facture')),
    numero int generated always as identity unique,
    statut text not null default 'brouillon'
        check (statut in ('brouillon', 'envoye', 'accepte', 'paye')),
    montant_total int not null default 0 check (montant_total >= 0),
    date_emission date not null default current_date
);

create table if not exists paiements (
    id uuid primary key default gen_random_uuid(),
    document_id uuid not null references documents(id),
    montant int not null check (montant > 0),
    mode text not null check (mode in ('especes', 'mobile_money')),
    date_paiement date not null default current_date
);


-- =====================================================================
-- INDEX (Postgres n'en crée pas automatiquement sur les clés étrangères)
-- =====================================================================

create index if not exists idx_produits_categorie on produits(categorie_id);
create index if not exists idx_options_produit on options_produit(produit_id);
create index if not exists idx_paliers_produit on paliers_prix(produit_id);
create index if not exists idx_commandes_client on commandes(client_id);
create index if not exists idx_commandes_date on commandes(created_at desc);
create index if not exists idx_lignes_commande on lignes_commande(commande_id);
create index if not exists idx_documents_commande on documents(commande_id);
create index if not exists idx_paiements_document on paiements(document_id);


-- =====================================================================
-- CHAPITRE 5 : SÉCURITÉ (ROW LEVEL SECURITY)
-- =====================================================================

-- Qui est connecté ? (security definer : lit profils sans être bloqué par le RLS)
create or replace function est_membre()
returns boolean
language sql stable security definer
set search_path = public
as $$
    select exists (select 1 from profils where id = auth.uid());
$$;

create or replace function est_proprietaire()
returns boolean
language sql stable security definer
set search_path = public
as $$
    select exists (select 1 from profils where id = auth.uid() and role = 'proprietaire');
$$;

alter table profils enable row level security;
alter table parametres enable row level security;
alter table categories enable row level security;
alter table produits enable row level security;
alter table options_produit enable row level security;
alter table paliers_prix enable row level security;
alter table clients enable row level security;
alter table commandes enable row level security;
alter table lignes_commande enable row level security;
alter table documents enable row level security;
alter table paiements enable row level security;

-- ---------- profils : chacun voit le sien, le propriétaire gère tout ----------
drop policy if exists "profils_lecture" on profils;
drop policy if exists "profils_gestion" on profils;
create policy "profils_lecture" on profils for select to authenticated
    using (id = auth.uid() or est_proprietaire());
create policy "profils_gestion" on profils for all to authenticated
    using (est_proprietaire()) with check (est_proprietaire());

-- ---------- parametres : lecture publique, modification par le propriétaire ----------
drop policy if exists "parametres_lecture" on parametres;
drop policy if exists "parametres_gestion" on parametres;
create policy "parametres_lecture" on parametres for select to anon, authenticated
    using (true);
create policy "parametres_gestion" on parametres for all to authenticated
    using (est_proprietaire()) with check (est_proprietaire());

-- ---------- catalogue : le public ne voit que l'actif, le propriétaire gère ----------
drop policy if exists "categories_lecture" on categories;
drop policy if exists "categories_gestion" on categories;
create policy "categories_lecture" on categories for select to anon, authenticated
    using (actif or est_membre());
create policy "categories_gestion" on categories for all to authenticated
    using (est_proprietaire()) with check (est_proprietaire());

drop policy if exists "produits_lecture" on produits;
drop policy if exists "produits_gestion" on produits;
create policy "produits_lecture" on produits for select to anon, authenticated
    using (actif or est_membre());
create policy "produits_gestion" on produits for all to authenticated
    using (est_proprietaire()) with check (est_proprietaire());

drop policy if exists "options_lecture" on options_produit;
drop policy if exists "options_gestion" on options_produit;
create policy "options_lecture" on options_produit for select to anon, authenticated
    using (true);
create policy "options_gestion" on options_produit for all to authenticated
    using (est_proprietaire()) with check (est_proprietaire());

drop policy if exists "paliers_lecture" on paliers_prix;
drop policy if exists "paliers_gestion" on paliers_prix;
create policy "paliers_lecture" on paliers_prix for select to anon, authenticated
    using (true);
create policy "paliers_gestion" on paliers_prix for all to authenticated
    using (est_proprietaire()) with check (est_proprietaire());

-- ---------- gestion : aucun accès public ----------
-- L'équipe (propriétaire + employés) lit, ajoute et modifie.
-- Seul le propriétaire peut supprimer.
do $$
declare t text;
begin
    foreach t in array array['clients', 'commandes', 'lignes_commande', 'documents', 'paiements'] loop
        execute format('drop policy if exists %I on %I', t || '_lecture', t);
        execute format('drop policy if exists %I on %I', t || '_ajout', t);
        execute format('drop policy if exists %I on %I', t || '_modif', t);
        execute format('drop policy if exists %I on %I', t || '_suppr', t);

        execute format('create policy %I on %I for select to authenticated using (est_membre())', t || '_lecture', t);
        execute format('create policy %I on %I for insert to authenticated with check (est_membre())', t || '_ajout', t);
        execute format('create policy %I on %I for update to authenticated using (est_membre()) with check (est_membre())', t || '_modif', t);
        execute format('create policy %I on %I for delete to authenticated using (est_proprietaire())', t || '_suppr', t);
    end loop;
end $$;


-- =====================================================================
-- COMMANDE DEPUIS LE SITE (visiteur sans compte)
-- p_lignes = [{"produit_id": "uuid", "quantite": 100, "options": ["uuid-option", ...]}]
-- Les prix sont toujours recalculés ici, jamais envoyés par le navigateur.
-- Les suppléments d'options sont comptés par unité.
-- =====================================================================

create or replace function passer_commande(
    p_nom text,
    p_telephone text,
    p_note text,
    p_date_souhaitee date,
    p_lignes jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_nom text := trim(coalesce(p_nom, ''));
    v_tel text := trim(coalesce(p_telephone, ''));
    v_client_id uuid;
    v_commande_id uuid;
    v_numero int;
    v_total bigint := 0;
    v_total_ligne bigint;
    v_ligne jsonb;
    v_produit produits%rowtype;
    v_qte int;
    v_prix int;
    v_supp int;
    v_options text;
begin
    -- ---------- validations ----------
    if v_nom = '' or v_tel = '' then
        raise exception 'Nom et téléphone obligatoires';
    end if;
    if v_tel !~ '^\+?[0-9]{8,15}$' then
        raise exception 'Numéro de téléphone invalide';
    end if;
    if length(v_nom) > 100 or length(coalesce(p_note, '')) > 1000 then
        raise exception 'Texte trop long';
    end if;
    if p_date_souhaitee is not null and p_date_souhaitee < current_date then
        raise exception 'Date souhaitée dans le passé';
    end if;
    if p_lignes is null or jsonb_typeof(p_lignes) <> 'array' or jsonb_array_length(p_lignes) = 0 then
        raise exception 'La commande est vide';
    end if;
    if jsonb_array_length(p_lignes) > 20 then
        raise exception 'Trop de lignes dans la commande';
    end if;

    -- ---------- client (identifié par son WhatsApp, son nom existant n'est pas écrasé) ----------
    insert into clients (nom, telephone_whatsapp)
    values (v_nom, v_tel)
    on conflict (telephone_whatsapp)
        do update set telephone_whatsapp = excluded.telephone_whatsapp
    returning id into v_client_id;

    -- ---------- limite anti-spam : 5 commandes par heure et par numéro ----------
    if (select count(*) from commandes
        where client_id = v_client_id and created_at > now() - interval '1 hour') >= 5 then
        raise exception 'Trop de commandes, réessayez plus tard';
    end if;

    insert into commandes (client_id, source, note_client, date_souhaitee)
    values (v_client_id, 'site', nullif(trim(p_note), ''), p_date_souhaitee)
    returning id, numero into v_commande_id, v_numero;

    -- ---------- lignes ----------
    for v_ligne in select value from jsonb_array_elements(p_lignes) loop
        v_qte := (v_ligne->>'quantite')::int;
        if v_qte is null or v_qte <= 0 or v_qte > 100000 then
            raise exception 'Quantité invalide';
        end if;

        select * into v_produit
        from produits
        where id = (v_ligne->>'produit_id')::uuid and actif;
        if not found then
            raise exception 'Produit introuvable ou indisponible';
        end if;

        -- options choisies de CE produit uniquement : supplément par unité + texte lisible
        select coalesce(sum(o.supplement_prix), 0),
               string_agg(o.groupe || ' : ' || o.libelle, ', ' order by o.groupe)
        into v_supp, v_options
        from options_produit o
        where o.produit_id = v_produit.id
          and o.id in (
              select t.x::uuid
              from jsonb_array_elements_text(coalesce(v_ligne->'options', '[]'::jsonb)) as t(x)
          );

        -- prix selon le mode
        if v_produit.mode_prix = 'fixe' then
            v_prix := v_produit.prix_base;
        elsif v_produit.mode_prix = 'par_quantite' then
            select p.prix_unitaire into v_prix
            from paliers_prix p
            where p.produit_id = v_produit.id and p.quantite_min <= v_qte
            order by p.quantite_min desc
            limit 1;
        else
            v_prix := null;  -- sur devis : le propriétaire fixera le prix
        end if;

        if v_prix is not null then
            v_prix := v_prix + v_supp;
            v_total_ligne := v_prix::bigint * v_qte;
            if v_total_ligne > 2000000000 then
                raise exception 'Montant trop élevé';
            end if;
        else
            v_total_ligne := null;
        end if;

        insert into lignes_commande
            (commande_id, produit_id, designation, options_choisies, quantite, prix_unitaire, total_ligne)
        values
            (v_commande_id, v_produit.id, v_produit.nom, v_options, v_qte, v_prix, v_total_ligne::int);

        v_total := v_total + coalesce(v_total_ligne, 0);
    end loop;

    if v_total > 2000000000 then
        raise exception 'Montant trop élevé';
    end if;

    update commandes set total = v_total::int where id = v_commande_id;

    return jsonb_build_object('commande_id', v_commande_id, 'numero', v_numero);
end;
$$;

revoke all on function passer_commande(text, text, text, date, jsonb) from public;
grant execute on function passer_commande(text, text, text, date, jsonb) to anon, authenticated;


-- =====================================================================
-- APRÈS LE LANCEMENT (à faire à la main, une seule fois)
-- =====================================================================
-- 1. Authentication > Users : créer le compte du propriétaire, copier son uuid.
-- 2. Créer son profil :
--      insert into profils (id, nom, role)
--      values ('UUID-COPIE', 'Nom du propriétaire', 'proprietaire');
-- 3. Renseigner l'imprimerie :
--      insert into parametres (nom_imprimerie, telephone_whatsapp)
--      values ('NOM DE L''IMPRIMERIE', '+242XXXXXXXXX');
-- 4. Authentication > Providers > Email : désactiver les inscriptions libres.